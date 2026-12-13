import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, statfsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getAssets } from '../assets/store.ts';
import type { Asset } from '../assets/types.ts';
import { autoBrand, defaultBrand, loadBrand } from '../brand/store.ts';
import { briefSchema, type Brief, type BriefInput, type BriefPatch } from '../creative/brief.ts';
import { planReel } from '../creative/planner.ts';
import { SetupError } from '../deps/browser.ts';
import { openWithDefaultApp } from '../deps/desktop.ts';
import { log } from '../deps/logger.ts';
import { APP_ROOT, subdir } from '../deps/paths.ts';
import { detectLanguage } from '../i18n/detect.ts';
import { t, type Lang, type MessageKey } from '../i18n/messages.ts';
import { renderReel, type RenderResult } from '../render/reel.ts';
import { defaultTts } from '../tts/providers.ts';
import { ffprobe } from '../validation/ffmpeg.ts';

export type VersionStatus = 'queued' | 'working' | 'done' | 'failed';

export interface ReelVersion {
  version: number;
  status: VersionStatus;
  stage: MessageKey;
  /** 0..1 */
  progress: number;
  brief: Brief;
  language: Lang;
  result?: RenderResult;
  /** User-facing explanation and one suggested action. */
  error?: string;
  notes: string[];
  startedAt: string;
  finishedAt?: string;
}

export interface Reel {
  reelId: string;
  title: string;
  createdAt: string;
  versions: ReelVersion[];
  /** The chat window showed the interactive view (so we do not open the player ourselves). */
  uiSeen?: boolean;
}

const reels = new Map<string, Reel>();
let queue: Promise<void> = Promise.resolve();
const STAGE_PROGRESS: Partial<Record<MessageKey, number>> = { stage_prepare: 0.03, stage_setup: 0.05, stage_compose: 0.1, stage_finish: 0.93, stage_check: 0.96 };

function file(reelId: string): string {
  return join(subdir('reels'), `${reelId}.json`);
}

function persist(reel: Reel): void {
  writeFileSync(file(reel.reelId), JSON.stringify(reel, null, 2), 'utf8');
}

export function getReel(reelId: string): Reel | null {
  if (!/^r[0-9a-f]{8}$/.test(reelId)) return null;
  const cached = reels.get(reelId);
  if (cached) return cached;
  if (!existsSync(file(reelId))) return null;
  const r = JSON.parse(readFileSync(file(reelId), 'utf8')) as Reel;
  // A version interrupted by a restart cannot resume; mark it so the user can retry.
  for (const v of r.versions) if (v.status === 'queued' || v.status === 'working') Object.assign(v, { status: 'failed', error: t('err_render', v.language) });
  reels.set(reelId, r);
  return r;
}

export function latest(reel: Reel): ReelVersion {
  return reel.versions[reel.versions.length - 1]!;
}

export function markUiSeen(reelId: string): void {
  const r = getReel(reelId);
  if (r && !r.uiSeen) {
    r.uiSeen = true;
    persist(r);
  }
}

function resolveLanguage(brief: Brief): Lang {
  if (brief.language) return brief.language;
  const brandLang = (defaultBrand()?.profile.defaultLanguage ?? 'pl') as Lang;
  return detectLanguage(`${brief.instruction} ${brief.headline}`, ['pl', 'en', 'de'].includes(brandLang) ? brandLang : 'pl');
}

/** Starts a new reel from a brief; rendering runs in the background. */
export function createReel(input: BriefInput): Reel {
  const brief = briefSchema.parse(input);
  const reel: Reel = { reelId: `r${randomBytes(4).toString('hex')}`, title: brief.title, createdAt: new Date().toISOString(), versions: [] };
  reels.set(reel.reelId, reel);
  enqueue(reel, brief);
  return reel;
}

/** New version of an existing reel with the requested changes; assets are reused. */
export function reviseReel(reelId: string, patch: BriefPatch): Reel | null {
  const reel = getReel(reelId);
  if (!reel) return null;
  const prev = latest(reel).brief;
  const merged = briefSchema.parse({ ...prev, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) });
  enqueue(reel, merged);
  return reel;
}

function enqueue(reel: Reel, brief: Brief): void {
  const v: ReelVersion = { version: reel.versions.length + 1, status: 'queued', stage: 'stage_prepare', progress: 0, brief, language: resolveLanguage(brief), notes: [], startedAt: new Date().toISOString() };
  reel.versions.push(v);
  persist(reel);
  queue = queue.then(() => runVersion(reel, v)).catch((e: unknown) => log('error', 'queue error', e));
}

function stage(reel: Reel, v: ReelVersion, key: MessageKey, fraction?: number): void {
  v.stage = key;
  v.progress = Math.max(v.progress, fraction ?? STAGE_PROGRESS[key] ?? v.progress);
  persist(reel);
}

function musicFor(brief: Brief, assets: Map<string, Asset>, notes: string[]): { file: string; license: string } | null {
  if (brief.music === 'none') return null;
  const user = assets.get(brief.music);
  if (user?.kind === 'audio') return { file: user.file, license: user.license ?? 'Provided by the user' };
  const mood = ['calm', 'upbeat', 'elegant'].includes(brief.music) ? brief.music : 'upbeat';
  const builtin = [join(APP_ROOT, 'music', `${mood}.m4a`), join(APP_ROOT, 'dist', 'music', `${mood}.m4a`)].find((p) => existsSync(p));
  if (!builtin) {
    notes.push('music-unavailable');
    return null;
  }
  return { file: builtin, license: 'Royalty-free music generated by Claude Reels' };
}

async function narrationFor(brief: Brief, language: Lang, workDir: string, notes: string[]): Promise<{ file: string; durationSeconds: number } | null> {
  if (!brief.narration) return null;
  const tts = defaultTts();
  if (!tts || !(await tts.available(language))) {
    notes.push('voice-unavailable');
    return null;
  }
  try {
    const out = join(workDir, `narration-${randomBytes(3).toString('hex')}.wav`);
    await tts.synthesize(brief.narration, language, out);
    return { file: out, durationSeconds: Number((await ffprobe(out)).format.duration ?? 0) };
  } catch {
    notes.push('voice-failed');
    return null;
  }
}

function userError(e: unknown, lang: Lang): string {
  if (e instanceof SetupError) return t('err_download', lang);
  const msg = (e as Error)?.message ?? '';
  if (/ENOSPC|no space/i.test(msg)) return t('err_disk', lang);
  return t('err_render', lang);
}

async function runVersion(reel: Reel, v: ReelVersion): Promise<void> {
  const lang = v.language;
  v.status = 'working';
  stage(reel, v, 'stage_prepare');
  try {
    try {
      if (statfsSync(subdir()).bavail * statfsSync(subdir()).bsize < 1.5e9) throw new Error('ENOSPC');
    } catch (e) {
      if ((e as Error).message === 'ENOSPC') throw e;
    }
    const { brief } = v;
    const ids = [...brief.photos, ...brief.clips.map((c) => (typeof c === 'string' ? c : c.id)), brief.logo, brief.websiteRecording, brief.music].filter((x): x is string => Boolean(x));
    const assets = getAssets(ids);
    const missing = ids.filter((id) => !assets.has(id) && !['calm', 'upbeat', 'elegant', 'none'].includes(id));
    if (missing.length) v.notes.push(`missing-assets:${missing.join(',')}`);

    const stored = brief.brand ? loadBrand(brief.brand) : defaultBrand();
    const brand = stored?.profile ?? autoBrand(brief.subject, [...assets.values()].filter((a) => a.kind !== 'audio').map((a) => a.palette));
    const logoId = brief.logo && assets.has(brief.logo) ? brief.logo : undefined;
    const workDir = subdir('jobs', reel.reelId);
    const music = musicFor(brief, assets, v.notes);
    const narration = await narrationFor(brief, lang, workDir, v.notes);

    stage(reel, v, 'stage_setup');
    stage(reel, v, 'stage_compose');
    const plan = planReel({ brief: { ...brief, logo: logoId }, language: lang, assets, brand, music, narration });
    v.notes.push(...plan.notes);
    const files: Array<{ rel: string; source: string }> = [...plan.files.entries()].map(([rel, source]) => ({ rel, source }));
    if (music) files.push({ rel: `assets/music${music.file.slice(music.file.lastIndexOf('.'))}`, source: music.file });
    if (narration) files.push({ rel: 'assets/narration.wav', source: narration.file });

    const suffix = v.version > 1 ? `-v${v.version}${lang !== reel.versions[0]!.language ? `-${lang}` : ''}` : '';
    v.result = await renderReel({
      reelId: reel.reelId,
      version: v.version,
      title: reel.title,
      language: lang,
      config: plan.config,
      files,
      brand,
      brandDir: stored?.dir ?? null,
      descriptions: { facebook: brief.facebookDescription, instagram: brief.instagramDescription, hashtags: brief.hashtags },
      nameSuffix: suffix,
      onProgress: (s, fraction) => {
        const key: MessageKey = s === 'render' ? 'stage_render' : s === 'render_late' ? 'stage_render_late' : s === 'finish' ? 'stage_finish' : s === 'check' ? 'stage_check' : s === 'retry' ? 'stage_retry' : 'stage_compose';
        stage(reel, v, key, s === 'render' || s === 'render_late' ? 0.12 + fraction * 0.8 : undefined);
      },
    });
    v.status = 'done';
    v.stage = 'done';
    v.progress = 1;
    v.finishedAt = new Date().toISOString();
    persist(reel);
    // Without the interactive view (other Claude clients), show the result in the system player.
    setTimeout(() => {
      if (!getReel(reel.reelId)?.uiSeen && v.result) void openWithDefaultApp(v.result.video);
    }, 8000);
  } catch (e) {
    log('error', `reel ${reel.reelId} v${v.version} failed`, e);
    v.status = 'failed';
    v.error = userError(e, lang);
    v.finishedAt = new Date().toISOString();
    persist(reel);
  }
}

/** Waits for the latest version to finish (or until the timeout). */
export async function waitFor(reelId: string, timeoutMs: number): Promise<ReelVersion | null> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const r = getReel(reelId);
    if (!r) return null;
    const v = latest(r);
    if (v.status === 'done' || v.status === 'failed' || Date.now() >= deadline) return v;
    await new Promise((res) => setTimeout(res, 400));
  }
}

/** Test helper: resolves when every queued render finished. */
export function idle(): Promise<void> {
  return queue;
}
