import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import type { BrandProfile, MediaInfo, VideoConfig } from '../schemas/index.ts';
import { ensureRenderingBrowser } from '../deps/browser.ts';
import { log } from '../deps/logger.ts';
import { APP_ROOT, slugify, subdir, videosDir } from '../deps/paths.ts';
import { ffmpeg, ffprobe, remotionBinariesDir } from '../validation/ffmpeg.ts';
import { checkLayout, parseLayoutLogs } from '../validation/layout-check.ts';
import { Report } from '../validation/report.ts';
import { REQUIRED_OUTPUT_CHECKS, validateOutput } from '../validation/validate-output.ts';
import { validateAssets } from './assets.ts';
import { getPlatform } from './platforms.ts';
import { buildRenderProps } from './render-props.ts';
import { planTimeline, validateTimeline } from './timing.ts';
import type { QualitySummary } from './verify-output.ts';

export interface RenderInput {
  reelId: string;
  version: number;
  title: string;
  language: 'pl' | 'en' | 'de';
  config: VideoConfig;
  /** Asset id → project-relative path ("assets/<id>.jpg"), plus source files. */
  files: Array<{ rel: string; source: string }>;
  brand: BrandProfile;
  brandDir: string | null;
  descriptions: { facebook: string; instagram: string; hashtags: string[] };
  /** Appended to file names of later versions, e.g. "-v2" or "-v3-de". */
  nameSuffix: string;
  onProgress: (stage: 'compose' | 'render' | 'render_late' | 'finish' | 'check' | 'retry', fraction: number) => void;
  /** Second attempt after a renderer crash: one browser tab, slower but more robust. */
  safeMode?: boolean;
  /** Aborts the render (cancelled or failed job). */
  signal?: AbortSignal;
}

/** Automatic adjustments made while rendering (the result is still correct). */
export type RenderAdjustment = 'text-smaller' | 'preview-unavailable';

export interface RenderResult {
  video: string;
  preview: string;
  cover: string;
  folder: string;
  facebookText: string;
  instagramText: string;
  facebookFile: string;
  instagramFile: string;
  durationSeconds: number;
  /** Duration planned by the timeline, which the file must match. */
  plannedDurationSeconds: number;
  validation: 'passed' | 'failed' | 'incomplete';
  quality: QualitySummary;
  adjustments: RenderAdjustment[];
  report: ReturnType<Report['toJSON']>;
  internalDir: string;
}

/** Location of the prebuilt Remotion bundle shipped with the extension. */
export function bundledSite(): string {
  for (const p of [join(APP_ROOT, 'remotion-bundle'), join(APP_ROOT, 'dist', 'remotion-bundle')]) if (existsSync(join(p, 'index.html'))) return p;
  throw new Error('The video templates are missing from the installation (remotion-bundle)');
}

function linkOrCopy(src: string, dest: string): void {
  mkdirSync(dirname(dest), { recursive: true });
  if (existsSync(dest)) rmSync(dest, { force: true });
  try {
    linkSync(src, dest);
  } catch {
    copyFileSync(src, dest);
  }
}

/** Mirrors the prebuilt site into the job folder (hard links) so assets can be added to public/. */
function stageSite(target: string): void {
  const src = bundledSite();
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else linkOrCopy(p, join(target, relative(src, p)));
    }
  };
  walk(src);
}

async function probeMedia(config: VideoConfig, projectDir: string): Promise<Record<string, MediaInfo>> {
  const out: Record<string, MediaInfo> = {};
  const refs = new Set<string>();
  JSON.stringify(config, (_k, v: unknown) => {
    if (typeof v === 'string' && /^assets\/.+\.(mp4|m4a|wav|mp3|jpg|png)$/.test(v)) refs.add(v);
    return v;
  });
  for (const ref of refs) {
    const p = await ffprobe(join(projectDir, ref));
    const v = p.streams.find((s) => s.codec_type === 'video');
    out[`p/${ref}`] = { durationSeconds: Number(p.format.duration ?? 0) || null, width: v?.width ?? null, height: v?.height ?? null, hasAudio: p.streams.some((s) => s.codec_type === 'audio'), hasVideo: Boolean(v) };
  }
  return out;
}

const DESC_NAMES: Record<string, { fb: string; ig: string }> = {
  pl: { fb: 'opis-facebook.txt', ig: 'opis-instagram.txt' },
  en: { fb: 'facebook-description.txt', ig: 'instagram-description.txt' },
  de: { fb: 'facebook-beschreibung.txt', ig: 'instagram-beschreibung.txt' },
};

export function formatDescription(caption: string, hashtags: string[], max = 30): string {
  const tags = [...new Set(hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)))].slice(0, max);
  return tags.length ? `${caption.trim()}\n\n${tags.join(' ')}\n` : `${caption.trim()}\n`;
}

/**
 * Renders one version of a reel and runs the quality checks. Text that does not fit is corrected
 * automatically (smaller type, rendered again). A renderer crash is thrown to the caller, which
 * decides whether to retry (see jobs/manager.ts).
 */
export async function renderReel(input: RenderInput): Promise<RenderResult> {
  const internalDir = join(subdir('jobs'), input.reelId, `v${input.version}`);
  rmSync(internalDir, { recursive: true, force: true });
  mkdirSync(internalDir, { recursive: true });
  input.onProgress('compose', 0);

  // Project folder = staged site; assets go to public/p/<rel>.
  const site = join(internalDir, 'site');
  stageSite(site);
  for (const f of input.files) linkOrCopy(f.source, join(internalDir, f.rel));

  const pre = new Report();
  validateTimeline(input.config, pre);
  validateAssets(input.config, internalDir, pre);
  if (pre.errors.length > 0) {
    log('error', 'plan validation failed', pre.errors);
    throw new Error(`plan invalid: ${pre.errors.map((e) => e.message).join('; ')}`);
  }

  const executable = await ensureRenderingBrowser();
  const media = await probeMedia(input.config, internalDir);
  const { renderMedia, renderStill, selectComposition, makeCancelSignal } = await import('@remotion/renderer');
  const binariesDirectory = remotionBinariesDir();

  const folder = join(videosDir(), `${slugify(input.title)}`);
  mkdirSync(folder, { recursive: true });
  const suffix = input.nameSuffix;
  const base = `${slugify(input.title)}${suffix}`;
  const video = join(folder, `${base}.mp4`);
  const cover = join(folder, `${base}-${input.language === 'pl' ? 'okladka' : 'cover'}.png`);

  let config = input.config;
  let attempt = 0;
  let layoutReport: Report;
  const adjustments: RenderAdjustment[] = [];
  const rawFile = join(internalDir, 'render.mp4');
  const aborted = () => {
    if (input.signal?.aborted) throw new Error('render cancelled');
  };
  for (;;) {
    attempt++;
    aborted();
    const { props, staged } = buildRenderProps({ config, projectDir: internalDir, language: input.language, brand: input.brand, brandDir: input.brandDir, media, layoutProbe: true });
    // Job assets and brand files (logo, fonts) go into the site's public folder.
    for (const st of staged) if (!st.publicPath.startsWith('https://')) linkOrCopy(st.file, join(site, 'public', ...st.publicPath.split('/')));
    const inputProps = props as unknown as Record<string, unknown>;
    const logs: string[] = [];
    {
      const { cancelSignal, cancel } = makeCancelSignal();
      const onAbort = () => cancel();
      input.signal?.addEventListener('abort', onAbort, { once: true });
      const composition = await selectComposition({ serveUrl: site, id: 'Reel', inputProps, browserExecutable: executable, binariesDirectory, logLevel: 'error' });
      input.onProgress('render', 0);
      await renderMedia({
        serveUrl: site,
        composition,
        inputProps,
        codec: 'h264',
        audioCodec: 'aac',
        audioBitrate: '192k',
        pixelFormat: 'yuv420p',
        colorSpace: 'bt709',
        crf: 18,
        x264Preset: 'medium',
        outputLocation: rawFile,
        overwrite: true,
        browserExecutable: executable,
        binariesDirectory,
        concurrency: input.safeMode ? 1 : null,
        cancelSignal,
        logLevel: 'error',
        onBrowserLog: (l) => {
          if (l.text.startsWith('[reels:')) logs.push(l.text);
        },
        onProgress: ({ progress }) => input.onProgress(progress < 0.55 ? 'render' : 'render_late', progress),
      });
      input.signal?.removeEventListener('abort', onAbort);
      aborted();
      input.onProgress('finish', 0.95);
      await ffmpeg(['-y', '-i', rawFile, '-c', 'copy', '-map', '0', '-movflags', '+faststart', video]);
      const coverComp = await selectComposition({ serveUrl: site, id: 'Cover', inputProps, browserExecutable: executable, binariesDirectory, logLevel: 'error' });
      await renderStill({ serveUrl: site, composition: coverComp, inputProps, output: cover, imageFormat: 'png', browserExecutable: executable, binariesDirectory, logLevel: 'error', overwrite: true });
      layoutReport = new Report();
      const platforms = config.platforms.map((p) => getPlatform(p));
      checkLayout(parseLayoutLogs(logs), props.safeZone, { minFontSizePx: 30, captionsMaxBottom: 0.68, coverCropAspect: platforms[0]?.cover.gridCropAspect }, layoutReport);
      const overflow = layoutReport.errors.some((e) => e.code === 'layout.overflow');
      if (overflow && attempt < 3) {
        // Recover: longer texts (often German/Polish) get smaller type, then render again.
        log('info', 'text overflow, re-rendering with smaller type', layoutReport.errors);
        input.onProgress('retry', 0);
        if (!adjustments.includes('text-smaller')) adjustments.push('text-smaller');
        config = { ...config, typography: { ...config.typography, scale: Math.max(0.65, config.typography.scale * 0.85) } };
        continue;
      }
      break;
    }
  }

  input.onProgress('check', 0.97);
  aborted();
  const duration = Number((await ffprobe(video)).format.duration ?? 0);
  const plannedDurationSeconds = planTimeline(config).durationSeconds;
  const out = await validateOutput(
    video,
    { width: config.format.width, height: config.format.height, fps: config.format.fps, durationSeconds: plannedDurationSeconds, expectAudio: Boolean(config.audio.music) || Object.keys(config.audio.voiceover).length > 0, platforms: config.platforms.map((p) => getPlatform(p)) },
    join(internalDir, 'frames'),
  );
  out.report.merge(layoutReport);
  const status = out.report.status(REQUIRED_OUTPUT_CHECKS);

  // Small preview for the chat window (optional: the full video does not depend on it).
  const preview = join(internalDir, 'preview.mp4');
  try {
    await ffmpeg(['-y', '-i', video, '-vf', 'scale=540:-2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', preview]);
  } catch (e) {
    log('warn', 'preview could not be made', e);
    rmSync(preview, { force: true });
    adjustments.push('preview-unavailable');
  }

  const names = DESC_NAMES[input.language] ?? DESC_NAMES.en!;
  const facebookText = formatDescription(input.descriptions.facebook, input.descriptions.hashtags, 5);
  const instagramText = formatDescription(input.descriptions.instagram, input.descriptions.hashtags, 30);
  const facebookFile = join(folder, suffix ? names.fb.replace('.txt', `${suffix}.txt`) : names.fb);
  const instagramFile = join(folder, suffix ? names.ig.replace('.txt', `${suffix}.txt`) : names.ig);
  writeFileSync(facebookFile, facebookText, 'utf8');
  writeFileSync(instagramFile, instagramText, 'utf8');

  const report = out.report.toJSON(REQUIRED_OUTPUT_CHECKS);
  writeFileSync(join(internalDir, 'validation.json'), JSON.stringify(report, null, 2));
  writeFileSync(join(internalDir, 'config.json'), JSON.stringify(config, null, 2));
  rmSync(rawFile, { force: true });
  rmSync(site, { recursive: true, force: true });
  log('info', `reel ${input.reelId} v${input.version} rendered`, { video, status, sizeBytes: statSync(video).size });
  const failedChecks = [...new Set([...report.checks.filter((c) => c.status === 'failed').map((c) => c.id), ...report.errors.map((e) => e.code)])];
  const quality: QualitySummary = { status, checksPassed: Number(report.summary.checksPassed), checksFailed: Number(report.summary.checksFailed), checksSkipped: Number(report.summary.checksSkipped), failed: failedChecks };
  return { video, preview, cover, folder, facebookText, instagramText, facebookFile, instagramFile, durationSeconds: duration, plannedDurationSeconds, validation: status, quality, adjustments, report, internalDir };
}
