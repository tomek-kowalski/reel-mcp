import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, BrowserContextOptions } from 'playwright';
import { recordingSchema, type RecordingConfig, type RecordingConfigInput } from '../../schemas/src/recording.ts';
import type { RecordingTimeline, TimelineEvent } from '../../schemas/src/render-props.ts';
import { ffmpeg, ffprobe } from '../../core/src/ffmpeg.ts';
import { ReelsError } from '../../core/src/report.ts';
import { runAction, type ActionContext } from './actions.ts';
import { reelsInitScript } from './init-script.ts';
import { NetworkTracker, waitForReady } from './readiness.ts';
import { installRequestGuard, type SafetyLog } from './safety.ts';
import { encodeFrames, Screencast, type ScreencastFrame } from './screencast.ts';

export interface RecordingResult {
  id: string;
  video: string;
  timeline: string;
  poster: string;
  durationSeconds: number;
  cached: boolean;
  warnings: string[];
  blockedRequests: SafetyLog['blockedRequests'];
  readinessMs: number;
}

export function recordingHash(cfg: RecordingConfig): string {
  return createHash('sha256').update(JSON.stringify(cfg)).digest('hex').slice(0, 16);
}

/** Capture size in device pixels, capped so the long side stays ≤ 2400 px, even dimensions. */
export function videoSize(cfg: RecordingConfig, viewport: { width: number; height: number }, dpr: number): { width: number; height: number } {
  const scale = Math.min(dpr, 2400 / Math.max(viewport.width, viewport.height));
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return { width: even(viewport.width * scale), height: even(viewport.height * scale) };
}

export async function launchBrowser(cfg: Pick<RecordingConfig, 'channel' | 'browserArgs'>): Promise<Browser> {
  const { chromium } = await import('playwright');
  try {
    return await chromium.launch({
      channel: cfg.channel,
      headless: true,
      // Software WebGL keeps Three.js/R3F scenes working on machines and CI runners without a GPU.
      args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars', ...cfg.browserArgs],
    });
  } catch (e) {
    throw new ReelsError('recorder.browser', `Could not start Chromium: ${(e as Error).message.split('\n')[0]}`, 'Run "reels setup --with-browsers" (installs Playwright Chromium) or set "channel": "chrome" / "msedge" to use an installed browser.');
  }
}

/**
 * Records one recording config: opens the page, waits for real readiness, performs the actions
 * and writes recordings/<id>.mp4 (H.264, trimmed to start when the app is ready), a timeline of
 * pointer events and a poster frame.
 */
export async function recordOne(input: RecordingConfigInput, projectDir: string, opts: { force?: boolean; browser?: Browser; log?: (m: string) => void; fps?: number } = {}): Promise<RecordingResult> {
  const log = opts.log ?? (() => {});
  const cfg = recordingSchema.parse(input);
  const dir = join(projectDir, 'recordings');
  mkdirSync(dir, { recursive: true });
  const video = join(dir, `${cfg.id}.mp4`);
  const timelineFile = join(dir, `${cfg.id}.timeline.json`);
  const metaFile = join(dir, `${cfg.id}.meta.json`);
  const poster = join(dir, cfg.id, 'poster.png');
  const hash = recordingHash(cfg);
  if (!opts.force && existsSync(video) && existsSync(metaFile)) {
    const meta = JSON.parse(readFileSync(metaFile, 'utf8')) as { hash: string; durationSeconds: number; warnings: string[]; blockedRequests: SafetyLog['blockedRequests']; readinessMs: number };
    if (meta.hash === hash) {
      log(`Recording "${cfg.id}" is up to date (configuration unchanged); reusing it.`);
      return { id: cfg.id, video, timeline: timelineFile, poster, durationSeconds: meta.durationSeconds, cached: true, warnings: meta.warnings, blockedRequests: meta.blockedRequests, readinessMs: meta.readinessMs };
    }
  }

  const { devices } = await import('playwright');
  const device = cfg.device ? devices[cfg.device] : undefined;
  if (cfg.device && !device) throw new ReelsError('recorder.device', `Unknown device "${cfg.device}"`, 'Use a Playwright device name such as "iPhone 15 Pro" or "Pixel 7".');
  const viewport = device?.viewport ?? cfg.viewport;
  const dpr = device?.deviceScaleFactor ?? cfg.deviceScaleFactor;
  const size = videoSize(cfg, viewport, dpr);
  const rawDir = join(projectDir, '.cache', 'raw-recordings', cfg.id);
  rmSync(rawDir, { recursive: true, force: true });
  mkdirSync(rawDir, { recursive: true });

  const browser = opts.browser ?? (await launchBrowser(cfg));
  const contextOptions: BrowserContextOptions = {
    ...(device ?? {}),
    viewport,
    deviceScaleFactor: dpr,
    colorScheme: cfg.colorScheme,
    locale: cfg.locale,
    serviceWorkers: 'block',
    reducedMotion: 'no-preference',
    ...(cfg.capture === 'video' ? { recordVideo: { dir: rawDir, size: viewport } } : {}),
  };
  const context = await browser.newContext(contextOptions);
  const safetyLog: SafetyLog = { blockedRequests: [] };
  const warnings: string[] = [];
  const events: TimelineEvent[] = [];
  let readyAt = 0;
  let startedAt = 0;
  let endedAt = 0;
  let readinessMs = 0;
  let failure: Error | null = null;
  let frames: ScreencastFrame[] = [];
  let screencast: Screencast | null = null;
  // Watchdog: a hung page (e.g. an endless dialog) must fail the recording, not block forever.
  let timedOut = false;
  const watchdog = setTimeout(() => {
    timedOut = true;
    void context.close().catch(() => undefined);
  }, cfg.readiness.timeoutMs + cfg.maxDuration * 2000 + 60_000);
  try {
    await context.addInitScript(reelsInitScript, { showCursor: cfg.showCursor, hideSelectors: cfg.hideSelectors });
    const page = await context.newPage();
    startedAt = Date.now(); // recordVideo starts with the page
    if (cfg.capture === 'screencast') {
      screencast = new Screencast(page, join(rawDir, 'frames'));
      await screencast.start(size.width, size.height);
    }
    await installRequestGuard(page, cfg.safety, safetyLog);
    const tracker = new NetworkTracker(page);
    log(`Opening ${cfg.url}…`);
    await page.goto(cfg.url, { waitUntil: 'domcontentloaded', timeout: cfg.readiness.timeoutMs });
    const ready = await waitForReady(page, tracker, cfg.readiness);
    readinessMs = ready.ms;
    warnings.push(...ready.warnings);
    log(`Ready after ${ready.ms} ms (${ready.steps.map((s) => `${s.step}${s.ok ? '' : '!'}`).join(', ')})`);
    // Park the pointer at the center so the first move starts from a natural spot.
    const pointer = { x: viewport.width / 2, y: viewport.height * 0.6 };
    await page.mouse.move(pointer.x, pointer.y);
    readyAt = Date.now();
    const ctx: ActionContext = { page, config: { ...cfg, viewport }, tracker, now: () => (Date.now() - readyAt) / 1000, events, screenshotDir: join(dir, cfg.id), warnings, pointer };
    events.push({ t: 0, type: 'move', x: Math.round(pointer.x), y: Math.round(pointer.y) });
    for (const [i, action] of cfg.actions.entries()) {
      if (ctx.now() > cfg.maxDuration) {
        warnings.push(`Stopped after ${cfg.maxDuration}s (maxDuration); ${cfg.actions.length - i} action(s) skipped`);
        break;
      }
      log(`  ${i + 1}/${cfg.actions.length} ${action.action}${action.label ? ` (${action.label})` : ''}`);
      await runAction(ctx, action);
    }
    if (screencast) await screencast.touch();
    endedAt = Date.now();
    if (screencast) frames = await screencast.stop();
    mkdirSync(join(dir, cfg.id), { recursive: true });
    await page.screenshot({ path: poster });
  } catch (e) {
    failure = e as Error;
    if (screencast) await screencast.stop().catch(() => []);
  } finally {
    clearTimeout(watchdog);
    await context.close().catch(() => undefined);
    if (!opts.browser) await browser.close();
  }
  if (timedOut) throw new ReelsError('recorder.timeout', `Recording "${cfg.id}" did not finish in time and was aborted`, 'Check the actions and readiness settings; run with fewer actions to find the one that hangs.');
  if (failure) throw new ReelsError('recorder.failed', `Recording "${cfg.id}" failed: ${failure.message}`);

  const duration = Math.max(0.5, (endedAt - readyAt) / 1000);
  const fps = opts.fps ?? 30;
  if (cfg.capture === 'screencast') {
    log(`Encoding ${cfg.id}.mp4 from ${frames.length} screencast frames (${duration.toFixed(2)}s)…`);
    await encodeFrames(frames, readyAt, endedAt, video, fps, rawDir);
  } else {
    const raw = readdirSync(rawDir).find((f) => f.endsWith('.webm'));
    if (!raw) throw new ReelsError('recorder.no-video', 'Playwright did not produce a video file');
    const offset = Math.max(0, (readyAt - startedAt) / 1000);
    log(`Encoding ${cfg.id}.mp4 (trim ${offset.toFixed(2)}s, ${duration.toFixed(2)}s)…`);
    await ffmpeg(['-y', '-ss', offset.toFixed(3), '-i', join(rawDir, raw), '-t', duration.toFixed(3), '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', String(fps), '-movflags', '+faststart', video]);
  }
  const probe = await ffprobe(video);
  const measured = Number(probe.format.duration ?? duration);

  const timeline: RecordingTimeline = { recordingId: cfg.id, viewport, deviceScaleFactor: dpr, durationSeconds: measured, events };
  writeFileSync(timelineFile, JSON.stringify(timeline, null, 2) + '\n', 'utf8');
  writeFileSync(
    metaFile,
    JSON.stringify({ id: cfg.id, hash, url: cfg.url, recordedAt: new Date().toISOString(), viewport, deviceScaleFactor: dpr, videoSize: size, durationSeconds: measured, readinessMs, warnings, blockedRequests: safetyLog.blockedRequests }, null, 2) + '\n',
    'utf8',
  );
  rmSync(rawDir, { recursive: true, force: true });
  return { id: cfg.id, video, timeline: timelineFile, poster, durationSeconds: measured, cached: false, warnings, blockedRequests: safetyLog.blockedRequests, readinessMs };
}

/** Records every recording of a project (or the ones listed), sharing one browser. */
export async function recordProject(recordings: RecordingConfigInput[], projectDir: string, opts: { only?: string[]; force?: boolean; log?: (m: string) => void; fps?: number } = {}): Promise<RecordingResult[]> {
  const list = opts.only && opts.only.length > 0 ? recordings.filter((r) => opts.only!.includes(r.id)) : recordings;
  if (list.length === 0) throw new ReelsError('recorder.none', 'No recordings configured', 'Add a "recordings" entry to project.json.');
  const results: RecordingResult[] = [];
  for (const r of list) results.push(await recordOne(r, projectDir, { force: opts.force, log: opts.log, fps: opts.fps }));
  return results;
}
