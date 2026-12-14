// Reel jobs: one authoritative state per version, shared safely between server processes.
//
// Claude Desktop can start several Claude Reels server processes at the same time (they share the
// data folder). Each version is owned by the process that renders it; that process alone writes
// its state. Other processes always read the current record from disk and treat a version as
// interrupted only when its owner process is really gone — never just because they did not start
// it themselves. There is no time limit: a long render is simply a long render.
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, rmSync, statfsSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getAssets } from '../assets/store.ts';
import type { Asset } from '../assets/types.ts';
import { autoBrand, defaultBrand, loadBrand } from '../brand/store.ts';
import { briefSchema, type Brief, type BriefInput, type BriefPatch } from '../creative/brief.ts';
import { planReel } from '../creative/planner.ts';
import { ensureRenderingBrowser, SetupError } from '../deps/browser.ts';
import { openWithDefaultApp } from '../deps/desktop.ts';
import { log } from '../deps/logger.ts';
import { APP_ROOT, subdir } from '../deps/paths.ts';
import { detectLanguage } from '../i18n/detect.ts';
import { t, type Lang, type MessageKey } from '../i18n/messages.ts';
import { renderReel, type RenderInput, type RenderResult } from '../render/reel.ts';
import { verifyFinalOutput, type ExpectedVideo } from '../render/verify-output.ts';
import { planTimeline } from '../render/timing.ts';
import { defaultTts } from '../tts/providers.ts';
import { ffprobe } from '../validation/ffmpeg.ts';
import { assertTransition, BlockingError, correction, isTerminal, issue, statusText, type Correction, type JobIssue, type JobState } from './state.ts';

export interface JobOwner {
  instance: string;
  pid: number;
  startedAt: string;
}

export interface ReelVersion {
  version: number;
  state: JobState;
  /** Within RENDERING: an automatic recovery or retry is running. */
  recovering: boolean;
  /** Within PREPARING: the video engine is set up for the first time. */
  firstSetup: boolean;
  /** 0..1 */
  progress: number;
  brief: Brief;
  language: Lang;
  result?: RenderResult;
  /** Blocking problems (only with FAILED). */
  errors: JobIssue[];
  /** Recoverable problems; the reel is still made. */
  warnings: JobIssue[];
  /** Information that does not affect the reel. */
  info: JobIssue[];
  corrections: Correction[];
  attempts: number;
  owner: JobOwner | null;
  startedAt: string;
  finishedAt?: string;
}

export interface Reel {
  reelId: string;
  title: string;
  createdAt: string;
  versions: ReelVersion[];
}

/** This server process. */
const INSTANCE = randomUUID();
const MAX_ATTEMPTS = 2;
/** The chat window asks every second; quiet for this long means it is not updating. */
const VIEW_ACTIVE_MS = 15_000;
/** Progress is written at most this often (other processes and the window read it). */
const PROGRESS_WRITE_MS = 400;
const PROGRESS: Partial<Record<JobState, number>> = { VALIDATING: 0.02, PREPARING: 0.05, RENDERING: 0.12, VERIFYING: 0.96 };

/** Reels with a version owned (rendered) by this process: memory is authoritative for those versions. */
const owned = new Map<string, Reel>();
const controllers = new Map<string, AbortController>();
let queue: Promise<void> = Promise.resolve();

/** Replaceable for tests: render, one-time setup and final verification. */
export interface JobDeps {
  render: (input: RenderInput) => Promise<RenderResult>;
  setup: (onFirstDownload: () => void) => Promise<unknown>;
  verify: typeof verifyFinalOutput;
}
const DEFAULT_DEPS: JobDeps = { render: renderReel, setup: (cb) => ensureRenderingBrowser(cb), verify: verifyFinalOutput };
let deps: JobDeps = DEFAULT_DEPS;
export function setJobDepsForTests(d: Partial<JobDeps> | null): void {
  deps = d ? { ...DEFAULT_DEPS, ...d } : DEFAULT_DEPS;
}

// ---------- storage ----------

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function file(reelId: string): string {
  return join(subdir('reels'), `${reelId}.json`);
}

function seenMarker(reelId: string): string {
  return join(subdir('reels'), `${reelId}.seen`);
}

/** Reads the stored record; tolerates a write in progress by another process. */
function readDisk(reelId: string): Reel | null {
  for (let i = 0; i < 5; i++) {
    if (!existsSync(file(reelId))) return null;
    try {
      return migrate(JSON.parse(readFileSync(file(reelId), 'utf8')) as Omit<Reel, 'versions'> & { versions: Array<Record<string, unknown>> });
    } catch {
      sleepSync(20); // another process is replacing the file; read again
    }
  }
  return null;
}

/** Records written by version 0.3.0 and earlier (status/stage/error/notes). */
function migrate(stored: Omit<Reel, 'versions'> & { versions: Array<Record<string, unknown>> }): Reel {
  const r = stored as unknown as Reel;
  r.versions = stored.versions.map((raw) => {
    if (typeof raw.state === 'string') return raw as unknown as ReelVersion;
    const v = raw as unknown as ReelVersion & { status?: string; error?: string };
    const state: JobState = v.status === 'done' ? 'COMPLETED' : v.status === 'failed' ? 'FAILED' : 'RENDERING';
    return {
      ...v,
      state,
      recovering: false,
      firstSetup: false,
      errors: state === 'FAILED' ? [{ level: 'ERROR', code: 'legacy', message: v.error ?? t('fail_render', v.language) }] : [],
      warnings: [],
      info: [],
      corrections: [],
      attempts: 1,
      owner: null,
    } as ReelVersion;
  });
  return r;
}

/** Atomic write (temporary file + rename) of the versions this process owns, keeping the others. */
function persist(reel: Reel): void {
  const disk = readDisk(reel.reelId);
  const merged: Reel = { ...reel, versions: mergeVersions(disk?.versions ?? [], reel.versions) };
  const tmp = `${file(reel.reelId)}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`;
  writeFileSync(tmp, JSON.stringify(merged, null, 2), 'utf8');
  for (let i = 0; ; i++) {
    try {
      renameSync(tmp, file(reel.reelId));
      return;
    } catch (e) {
      if (i >= 20) {
        rmSync(tmp, { force: true });
        throw e;
      }
      sleepSync(25); // the target is briefly open in another process (Windows)
    }
  }
}

function mine(v: ReelVersion): boolean {
  return v.owner?.instance === INSTANCE;
}

/** Own versions come from memory, all others from disk. */
function mergeVersions(disk: ReelVersion[], memory: ReelVersion[]): ReelVersion[] {
  const byNumber = new Map<number, ReelVersion>();
  for (const v of disk) byNumber.set(v.version, v);
  for (const v of memory) if (mine(v) || !byNumber.has(v.version)) byNumber.set(v.version, v);
  return [...byNumber.values()].sort((a, b) => a.version - b.version);
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * A version running in another process is interrupted only when that process has exited. How long
 * the render takes never matters.
 */
export function ownerAlive(owner: JobOwner | null): boolean {
  if (!owner) return false;
  if (owner.instance === INSTANCE) return true;
  return pidAlive(owner.pid);
}

function presentInterrupted(v: ReelVersion): ReelVersion {
  if (isTerminal(v.state) || ownerAlive(v.owner)) return v;
  return { ...v, state: 'FAILED', recovering: false, errors: [issue('ERROR', 'interrupted', 'fail_interrupted', v.language)] };
}

export function getReel(reelId: string): Reel | null {
  if (!/^r[0-9a-f]{8}$/.test(reelId)) return null;
  const mem = owned.get(reelId);
  const disk = readDisk(reelId);
  if (!mem && !disk) return null;
  if (!disk) return mem!;
  const versions = mem ? mergeVersions(disk.versions, mem.versions) : disk.versions;
  return { ...(mem ?? disk), versions: versions.map(presentInterrupted) };
}

export function latest(reel: Reel): ReelVersion {
  return reel.versions[reel.versions.length - 1]!;
}

/** Called on every status request of the chat window (from any process): records that it is updating. */
export function markUiSeen(reelId: string): void {
  if (!/^r[0-9a-f]{8}$/.test(reelId)) return;
  const marker = seenMarker(reelId);
  try {
    if (!existsSync(marker)) writeFileSync(marker, new Date().toISOString());
    else utimesSync(marker, new Date(), new Date());
  } catch {
    // the marker is only a hint
  }
}

/** The chat window asked for an update recently, so it will show the finished reel itself. */
export function uiActive(reelId: string, withinMs = VIEW_ACTIVE_MS): boolean {
  try {
    return Date.now() - statSync(seenMarker(reelId)).mtimeMs < withinMs;
  } catch {
    return false;
  }
}

// ---------- creating and changing reels ----------

function resolveLanguage(brief: Brief): Lang {
  if (brief.language) return brief.language;
  const brandLang = (defaultBrand()?.profile.defaultLanguage ?? 'pl') as Lang;
  return detectLanguage(`${brief.instruction} ${brief.headline}`, ['pl', 'en', 'de'].includes(brandLang) ? brandLang : 'pl');
}

/** Starts a new reel from a brief; rendering runs in the background. */
export function createReel(input: BriefInput): Reel {
  const brief = briefSchema.parse(input);
  const reel: Reel = { reelId: `r${randomBytes(4).toString('hex')}`, title: brief.title, createdAt: new Date().toISOString(), versions: [] };
  owned.set(reel.reelId, reel);
  enqueue(reel, brief);
  return reel;
}

/** New version of an existing reel with the requested changes; assets are reused. */
export function reviseReel(reelId: string, patch: BriefPatch): Reel | null {
  const current = getReel(reelId);
  if (!current) return null;
  const reel: Reel = owned.get(reelId) ?? { ...current, versions: [...current.versions] };
  reel.versions = mergeVersions(current.versions, reel.versions);
  owned.set(reelId, reel);
  const prev = latest(reel).brief;
  const merged = briefSchema.parse({ ...prev, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) });
  enqueue(reel, merged);
  return reel;
}

/** Cancels the running version (only in the process that renders it). */
export function cancelReel(reelId: string): boolean {
  const reel = owned.get(reelId);
  const v = reel ? latest(reel) : null;
  if (!reel || !v || !mine(v) || isTerminal(v.state)) return false;
  v.state = 'CANCELLED';
  v.recovering = false;
  v.finishedAt = new Date().toISOString();
  persist(reel);
  controllers.get(`${reelId}:${v.version}`)?.abort();
  return true;
}

function enqueue(reel: Reel, brief: Brief): void {
  const v: ReelVersion = {
    version: reel.versions.length + 1,
    state: 'IDLE',
    recovering: false,
    firstSetup: false,
    progress: 0,
    brief,
    language: resolveLanguage(brief),
    errors: [],
    warnings: [],
    info: [],
    corrections: [],
    attempts: 0,
    owner: { instance: INSTANCE, pid: process.pid, startedAt: new Date().toISOString() },
    startedAt: new Date().toISOString(),
  };
  reel.versions.push(v);
  persist(reel);
  queue = queue.then(() => runVersion(reel, v)).catch((e: unknown) => log('error', 'queue error', e));
}

// ---------- running one version ----------

class Cancelled extends Error {}

/** Moves to the next state; a cancelled version stops here. */
function to(reel: Reel, v: ReelVersion, next: JobState): void {
  if (v.state === 'CANCELLED') throw new Cancelled('cancelled');
  assertTransition(v.state, next);
  v.state = next;
  v.recovering = false;
  v.progress = Math.max(v.progress, PROGRESS[next] ?? v.progress);
  persist(reel);
}

function warn(v: ReelVersion, code: string, key: MessageKey, vars: Record<string, string> = {}): void {
  if (!v.warnings.some((w) => w.code === code && w.message === t(key, v.language, vars))) v.warnings.push(issue('WARNING', code, key, v.language, vars));
}

function inform(v: ReelVersion, code: string, key: MessageKey): void {
  if (!v.info.some((i) => i.code === code)) v.info.push(issue('INFO', code, key, v.language));
}

function musicFor(brief: Brief, assets: Map<string, Asset>, v: ReelVersion): { file: string; license: string } | null {
  if (brief.music === 'none') return null;
  const user = assets.get(brief.music);
  if (user?.kind === 'audio') return { file: user.file, license: user.license ?? 'Provided by the user' };
  const mood = ['calm', 'upbeat', 'elegant'].includes(brief.music) ? brief.music : 'upbeat';
  const builtin = [join(APP_ROOT, 'music', `${mood}.m4a`), join(APP_ROOT, 'dist', 'music', `${mood}.m4a`)].find((p) => existsSync(p));
  if (!builtin) {
    warn(v, 'music-unavailable', 'issue_music_unavailable');
    return null;
  }
  return { file: builtin, license: 'Royalty-free music generated by Claude Reels' };
}

async function narrationFor(brief: Brief, v: ReelVersion, workDir: string): Promise<{ file: string; durationSeconds: number } | null> {
  if (!brief.narration) return null;
  const tts = defaultTts();
  if (!tts || !(await tts.available(v.language))) {
    warn(v, 'voice-unavailable', 'issue_voice_unavailable');
    return null;
  }
  try {
    const out = join(workDir, `narration-${randomBytes(3).toString('hex')}.wav`);
    await tts.synthesize(brief.narration, v.language, out);
    return { file: out, durationSeconds: Number((await ffprobe(out)).format.duration ?? 0) };
  } catch {
    warn(v, 'voice-failed', 'issue_voice_failed');
    return null;
  }
}

/** Classifies the media of the brief: what is usable, what is skipped (with a warning). */
function checkMedia(brief: Brief, assets: Map<string, Asset>, v: ReelVersion): { requested: number; usable: number } {
  const name = (id: string) => assets.get(id)?.name ?? id;
  const photoIds = brief.photos;
  const clipIds = brief.clips.map((c) => (typeof c === 'string' ? c : c.id));
  let usable = 0;
  for (const id of photoIds) {
    if (assets.get(id)?.kind === 'image') usable++;
    else warn(v, 'media-skipped', 'issue_media_skipped', { name: name(id) });
  }
  for (const id of clipIds) {
    if (assets.get(id)?.kind === 'video') usable++;
    else warn(v, 'media-skipped', 'issue_media_skipped', { name: name(id) });
  }
  if (brief.websiteRecording) {
    if (assets.get(brief.websiteRecording)?.kind === 'video') usable++;
    else warn(v, 'media-skipped', 'issue_media_skipped', { name: name(brief.websiteRecording) });
  }
  const requested = photoIds.length + clipIds.length + (brief.websiteRecording ? 1 : 0);
  // Corrections made on import, for the media actually used.
  for (const id of [...photoIds, ...clipIds]) {
    const a = assets.get(id);
    for (const c of a?.corrections ?? []) {
      const key: MessageKey = c === 'image-resized' ? 'corr_image_resized' : c === 'image-converted' ? 'corr_image_converted' : 'corr_video_converted';
      if (!v.corrections.some((x) => x.code === c && x.message === t(key, v.language, { name: a!.name }))) v.corrections.push(correction(c, key, v.language, { name: a!.name }));
    }
  }
  return { requested, usable };
}

/** Errors that a second attempt cannot fix. */
function blockingFrom(e: unknown): BlockingError | null {
  if (e instanceof BlockingError) return e;
  if (e instanceof SetupError) return new BlockingError('setup', 'err_download', (e as Error).message);
  const msg = (e as Error)?.message ?? '';
  if (/ENOSPC|no space/i.test(msg)) return new BlockingError('disk', 'err_disk', msg);
  if (/^plan invalid/.test(msg)) return new BlockingError('plan', 'fail_plan', msg);
  return null;
}

async function runVersion(reel: Reel, v: ReelVersion): Promise<void> {
  const key = `${reel.reelId}:${v.version}`;
  const controller = new AbortController();
  controllers.set(key, controller);
  try {
    to(reel, v, 'VALIDATING');
    try {
      const fs = statfsSync(subdir());
      if (fs.bavail * fs.bsize < 1.5e9) throw new BlockingError('disk', 'err_disk');
    } catch (e) {
      if (e instanceof BlockingError) throw e;
    }
    const { brief } = v;
    const ids = [...brief.photos, ...brief.clips.map((c) => (typeof c === 'string' ? c : c.id)), brief.logo, brief.websiteRecording, brief.music].filter((x): x is string => Boolean(x));
    const assets = getAssets(ids);
    const media = checkMedia(brief, assets, v);
    if (media.requested > 0 && media.usable === 0) throw new BlockingError('no-media', 'fail_no_media');
    const stored = brief.brand ? loadBrand(brief.brand) : defaultBrand();
    const brand = stored?.profile ?? autoBrand(brief.subject, [...assets.values()].filter((a) => a.kind !== 'audio').map((a) => a.palette));
    const logoId = brief.logo && assets.get(brief.logo)?.kind === 'image' ? brief.logo : undefined;
    if (brief.logo && !logoId) warn(v, 'logo-unusable', 'issue_logo_unusable');
    if (!logoId && !brand.logos.light && !brand.logos.primary) inform(v, 'no-logo', 'issue_no_logo');
    if (!stored) inform(v, 'no-brand', 'issue_no_brand');
    persist(reel);

    to(reel, v, 'PREPARING');
    const workDir = subdir('jobs', reel.reelId);
    const music = musicFor(brief, assets, v);
    const narration = await narrationFor(brief, v, workDir);
    let plan: ReturnType<typeof planReel>;
    try {
      plan = planReel({ brief: { ...brief, logo: logoId }, language: v.language, assets, brand, music, narration });
    } catch (e) {
      throw new BlockingError('plan', 'fail_plan', (e as Error).message);
    }
    const files: Array<{ rel: string; source: string }> = [...plan.files.entries()].map(([rel, source]) => ({ rel, source }));
    if (music) files.push({ rel: `assets/music${music.file.slice(music.file.lastIndexOf('.'))}`, source: music.file });
    if (narration) files.push({ rel: 'assets/narration.wav', source: narration.file });
    await deps.setup(() => {
      v.firstSetup = true;
      persist(reel);
    });

    to(reel, v, 'RENDERING');
    const first = reel.versions[0]!;
    const suffix = v.version > 1 ? `-v${v.version}${v.language !== first.language ? `-${v.language}` : ''}` : '';
    let result: RenderResult | null = null;
    let lastProgressWrite = 0;
    while (!result) {
      v.attempts++;
      persist(reel);
      try {
        result = await deps.render({
          reelId: reel.reelId,
          version: v.version,
          title: reel.title,
          language: v.language,
          config: plan.config,
          files,
          brand,
          brandDir: stored?.dir ?? null,
          descriptions: { facebook: brief.facebookDescription, instagram: brief.instagramDescription, hashtags: brief.hashtags },
          nameSuffix: suffix,
          safeMode: v.attempts > 1,
          signal: controller.signal,
          onProgress: (s, fraction) => {
            if (v.state !== 'RENDERING') return; // late updates after cancel/failure are ignored
            const wasRecovering = v.recovering;
            if (s === 'retry') v.recovering = true;
            if (s === 'render' || s === 'render_late') v.progress = Math.max(v.progress, 0.12 + fraction * 0.8);
            if (s === 'finish') v.progress = Math.max(v.progress, 0.93);
            const now = Date.now();
            if (v.recovering !== wasRecovering || s === 'finish' || now - lastProgressWrite >= PROGRESS_WRITE_MS) {
              lastProgressWrite = now;
              try {
                persist(reel);
              } catch (e) {
                log('warn', 'progress write failed', e);
              }
            }
          },
        });
      } catch (e) {
        if (controller.signal.aborted || v.state === 'CANCELLED') throw new Cancelled('cancelled');
        const blocking = blockingFrom(e);
        if (blocking) throw blocking;
        log('error', `render attempt ${v.attempts} of ${reel.reelId} v${v.version} failed`, e);
        if (v.attempts >= MAX_ATTEMPTS) throw new BlockingError('render', 'fail_render', (e as Error)?.message);
        // Recoverable: try again with safer settings. The job stays in RENDERING.
        v.recovering = true;
        warn(v, 'render-retried', 'issue_render_retried');
        persist(reel);
      }
    }

    to(reel, v, 'VERIFYING');
    for (const a of result.adjustments ?? []) {
      if (a === 'text-smaller') v.corrections.push(correction('text-smaller', 'corr_text_smaller', v.language));
      if (a === 'preview-unavailable') inform(v, 'preview-unavailable', 'issue_preview_unavailable');
    }
    const expected: ExpectedVideo = {
      width: plan.config.format.width,
      height: plan.config.format.height,
      fps: plan.config.format.fps,
      durationSeconds: result.plannedDurationSeconds ?? planTimeline(plan.config).durationSeconds,
    };
    const verification = await deps.verify(result.video, expected, result.quality ?? null);
    if (!verification.ok) {
      log('error', `verification of ${reel.reelId} v${v.version} failed`, verification.problems);
      const p = verification.problems[0]!;
      throw new BlockingError(p.code, p.kind === 'quality' ? 'fail_quality' : 'fail_output', verification.problems.map((x) => `${x.code}: ${x.detail}`).join('; '));
    }
    v.result = result;
    to(reel, v, 'COMPLETED');
    v.progress = 1;
    v.finishedAt = new Date().toISOString();
    persist(reel);
    // Delivery never depends on the chat window alone: if it is not updating (another Claude
    // client, or the window stopped asking), the finished video opens in the system player.
    setTimeout(() => {
      if (v.result && !uiActive(reel.reelId)) {
        log('info', `chat window not updating; opening ${reel.reelId} v${v.version} in the video player`);
        void openWithDefaultApp(v.result.video);
      }
    }, 5000).unref?.();
  } catch (e) {
    if (e instanceof Cancelled || v.state === 'CANCELLED') {
      log('info', `reel ${reel.reelId} v${v.version} cancelled`);
      return;
    }
    const blocking = blockingFrom(e) ?? new BlockingError('render', 'fail_render', (e as Error)?.message);
    log('error', `reel ${reel.reelId} v${v.version} failed (${blocking.code})`, e);
    v.errors = [issue('ERROR', blocking.code, blocking.reasonKey, v.language)];
    v.state = 'FAILED';
    v.recovering = false;
    v.finishedAt = new Date().toISOString();
    persist(reel);
  } finally {
    controllers.delete(key);
  }
}

/** The status line for a version (single source for the chat window and Claude). */
export function versionStatusText(v: ReelVersion): string {
  return statusText({ state: v.state, recovering: v.recovering, firstSetup: v.firstSetup, warnings: adjustedCount(v), errors: v.errors, language: v.language });
}

/** Warnings plus visible corrections: the reason for "some materials were skipped or adjusted". */
export function adjustedCount(v: ReelVersion): number {
  return v.warnings.length + v.corrections.filter((c) => c.code !== 'image-resized').length;
}

/**
 * Waits only for the quick local checks of a new version (materials, branding) so that a blocking
 * problem is reported right away. It never waits for the render itself: tool calls return at once
 * and the progress bar shows the rest, however long it takes.
 */
export async function waitForStart(reelId: string, maxMs = 3000): Promise<ReelVersion | null> {
  const until = Date.now() + maxMs;
  for (;;) {
    const r = getReel(reelId);
    if (!r) return null;
    const v = latest(r);
    if (isTerminal(v.state) || !['IDLE', 'VALIDATING'].includes(v.state) || Date.now() >= until) return v;
    await new Promise((res) => setTimeout(res, 100));
  }
}

/** Test helper: resolves when every queued render finished. */
export function idle(): Promise<void> {
  return queue;
}
