import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BrandProfile, MediaInfo, PlatformId, ReelRenderProps, VideoConfig } from '../../schemas/src/index.ts';
import { loadBrand, selectedBrand } from './brand-store.ts';
import { bundleProject, stagePublicDir } from './bundle.ts';
import { toSrt } from './captions.ts';
import { ffmpeg, remotionBinariesDir } from './ffmpeg.ts';
import { checkLayout, parseLayoutLogs } from './layout-check.ts';
import { variantLanguages } from './localize.ts';
import { probeProjectMedia } from './media-info.ts';
import { socialText, writePublishManifest, normalizeHashtags, type VariantOutput } from './outputs.ts';
import { getPlatform } from './platforms.ts';
import { loadProject, outputFileNames } from './project.ts';
import { buildRenderProps, type StagedFile } from './render-props.ts';
import { Report, ReelsError } from './report.ts';
import { loadTtsProvider } from './tts.ts';
import { validateConfig } from './validate-config.ts';
import { REQUIRED_OUTPUT_CHECKS, validateOutput } from './validate-output.ts';

export type Quality = 'draft' | 'standard' | 'high';

const QUALITY: Record<Quality, { crf: number; preset: 'veryfast' | 'medium' | 'slow'; scale: number }> = {
  draft: { crf: 28, preset: 'veryfast', scale: 0.5 },
  standard: { crf: 21, preset: 'medium', scale: 1 },
  high: { crf: 18, preset: 'slow', scale: 1 },
};

export interface RenderOptions {
  projectDir: string;
  languages?: string[];
  quality?: Quality;
  /** Render even when config validation reports errors (never used for final output). */
  force?: boolean;
  skipCover?: boolean;
  skipValidation?: boolean;
  /** Write to previews/ instead of output/ (draft renders). */
  preview?: boolean;
  scene?: string;
  cwd?: string;
  log?: (msg: string) => void;
  concurrency?: number | null;
}

export interface RenderContext {
  config: VideoConfig;
  brand: BrandProfile | null;
  brandDir: string | null;
  media: Record<string, MediaInfo>;
  serveUrl: string;
  publicDir: string;
}

/** Loads the project, probes media, stages assets and bundles once for all variants. */
export async function prepareRender(projectDir: string, opts: { cwd?: string; log?: (m: string) => void; languages?: string[] } = {}): Promise<RenderContext & { staged: StagedFile[] }> {
  const log = opts.log ?? (() => {});
  const { config } = loadProject(projectDir);
  const brandId = config.brandProfile ?? selectedBrand(opts.cwd);
  let brand: BrandProfile | null = null;
  let brandDir: string | null = null;
  if (brandId) {
    const b = loadBrand(brandId, opts.cwd);
    brand = b.profile;
    brandDir = b.location.dir;
  }
  const probeReport = new Report();
  const media = await probeProjectMedia(config, projectDir, probeReport);
  if (probeReport.errors.length > 0) {
    throw new ReelsError('media.invalid', probeReport.errors.map((e) => e.message).join('\n'));
  }
  // Collect every file any variant needs, then stage and bundle once.
  const staged: StagedFile[] = [];
  for (const lang of opts.languages ?? variantLanguages(config)) {
    staged.push(...buildRenderProps({ config, projectDir, language: lang, brand, brandDir, media }).staged);
  }
  const publicDir = join(projectDir, '.cache', 'public');
  stagePublicDir(publicDir, staged);
  log('Bundling compositions…');
  let lastPct = -10;
  const serveUrl = await bundleProject({
    projectDir,
    publicDir,
    outDir: join(projectDir, '.cache', 'bundle'),
    onProgress: (p) => {
      if (p - lastPct >= 25) {
        lastPct = p;
        log(`  bundle ${p}%`);
      }
    },
  });
  return { config, brand, brandDir, media, serveUrl, publicDir, staged };
}

export interface RenderedVariant extends VariantOutput {
  layoutSamples: number;
  report: Report;
}

async function renderVariant(ctx: RenderContext, language: string, opts: RenderOptions, outDir: string, multi: boolean): Promise<RenderedVariant> {
  const log = opts.log ?? (() => {});
  const { renderMedia, renderStill, selectComposition } = await import('@remotion/renderer');
  const quality = QUALITY[opts.quality ?? ctx.config.output.quality];
  const report = new Report();
  const names = outputFileNames(ctx.config, language, multi);
  const { props } = buildRenderProps({ config: ctx.config, projectDir: opts.projectDir, language, brand: ctx.brand, brandDir: ctx.brandDir, media: ctx.media, layoutProbe: true, onlyScene: opts.scene ?? null });
  const inputProps = props as unknown as Record<string, unknown>;
  const logs: string[] = [];
  const onBrowserLog = (l: { text: string; type: string }) => {
    if (l.text.startsWith('[reels:')) logs.push(l.text);
    else if (l.type === 'error') log(`  [browser] ${l.text}`);
  };
  const binariesDirectory = remotionBinariesDir();

  const composition = await selectComposition({ serveUrl: ctx.serveUrl, id: 'Reel', inputProps, binariesDirectory, logLevel: 'error' });
  const tmp = join(outDir, `.${names.video}.tmp.mp4`);
  const finalFile = join(outDir, names.video);
  log(`Rendering ${language} (${composition.width}×${composition.height}, ${composition.fps} fps, ${composition.durationInFrames} frames)…`);
  let lastPct = -10;
  await renderMedia({
    serveUrl: ctx.serveUrl,
    composition,
    inputProps,
    codec: 'h264',
    audioCodec: 'aac',
    audioBitrate: ctx.config.output.audioBitrate as `${number}k`,
    pixelFormat: 'yuv420p',
    // BT.709 limited range: Remotion otherwise tags full-range (yuvj420p) output.
    colorSpace: 'bt709',
    crf: ctx.config.output.crf ?? quality.crf,
    x264Preset: ctx.config.output.x264Preset ?? quality.preset,
    scale: quality.scale,
    outputLocation: tmp,
    overwrite: true,
    concurrency: opts.concurrency ?? null,
    binariesDirectory,
    onBrowserLog,
    logLevel: 'error',
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 100);
      if (pct - lastPct >= 10) {
        lastPct = pct;
        log(`  ${language}: ${pct}%`);
      }
    },
  });
  // Web-optimize: move the moov atom to the front without re-encoding.
  await ffmpeg(['-y', '-i', tmp, '-c', 'copy', '-map', '0', '-movflags', '+faststart', finalFile]);
  rmSync(tmp, { force: true });

  let cover: string | null = null;
  if (!opts.skipCover && !opts.scene) {
    const coverFile = join(outDir, names.cover);
    const at = ctx.config.output.cover.at;
    if (at !== undefined) {
      await renderStill({ serveUrl: ctx.serveUrl, composition, inputProps, output: coverFile, frame: Math.min(composition.durationInFrames - 1, Math.round(at * composition.fps)), imageFormat: 'png', binariesDirectory, onBrowserLog, logLevel: 'error', overwrite: true });
    } else {
      const coverComp = await selectComposition({ serveUrl: ctx.serveUrl, id: 'Cover', inputProps, binariesDirectory, logLevel: 'error' });
      await renderStill({ serveUrl: ctx.serveUrl, composition: coverComp, inputProps, output: coverFile, imageFormat: 'png', binariesDirectory, onBrowserLog, logLevel: 'error', overwrite: true });
    }
    cover = names.cover;
  }

  let subtitles: string | null = null;
  if (props.captions.enabled && props.captions.cues.length > 0) {
    writeFileSync(join(outDir, names.srt), toSrt(props.captions.cues), 'utf8');
    subtitles = names.srt;
  }

  const descriptions: VariantOutput['descriptions'] = {};
  if (!opts.preview) {
    for (const pid of ctx.config.platforms) {
      const text = socialText(ctx.config, ctx.brand, language, pid, report);
      if (text) {
        const file = names[pid as 'instagram' | 'facebook'];
        writeFileSync(join(outDir, file), text, 'utf8');
        descriptions[pid] = file;
      }
    }
  }

  // Layout checks from the real browser layout (scale back draft renders to full size).
  const samples = parseLayoutLogs(logs).map((s) => ({ ...s, width: props.width, height: props.height }));
  const platforms = ctx.config.platforms.map((p: PlatformId) => getPlatform(p));
  checkLayout(samples, props.safeZone, {
    minFontSizePx: Math.max(...platforms.map((p) => p.text.minFontSizePx)),
    captionsMaxBottom: Math.min(...platforms.map((p) => p.captions.maxBottom)),
    coverCropAspect: platforms[0]?.cover.gridCropAspect,
  }, report);
  const sceneCount = opts.scene ? 1 : props.scenes.length;
  const probedScenes = new Set(samples.filter((s) => !s.scene.startsWith('captions-') && s.scene !== 'cover').map((s) => s.scene));
  report.check({
    id: 'layout.probe',
    label: 'Text layout measured in the browser',
    status: probedScenes.size >= sceneCount ? (report.issues.some((i) => i.code === 'layout.overflow') ? 'failed' : 'passed') : 'skipped',
    measured: { scenesMeasured: probedScenes.size, scenes: sceneCount, samples: samples.length },
  });

  return {
    language,
    video: names.video,
    cover,
    subtitles,
    descriptions,
    hashtags: normalizeHashtags(ctx.config.social[language]?.instagram?.hashtags ?? []),
    validationStatus: 'incomplete',
    durationSeconds: props.durationInFrames / props.fps,
    layoutSamples: samples.length,
    report,
  };
}

export interface RenderResult {
  outputDir: string;
  variants: RenderedVariant[];
  configReport: Report;
  validationFile: string | null;
  metadataFile: string;
  manifestFile: string | null;
}

/** Validates the config, renders every requested language variant and validates each MP4. */
export async function renderProject(opts: RenderOptions): Promise<RenderResult> {
  const log = opts.log ?? (() => {});
  const cv = validateConfig(opts.projectDir, { cwd: opts.cwd, hasTts: loadTtsProvider(opts.cwd) !== null });
  if (!cv.config) throw new ReelsError('project.invalid', cv.report.errors.map((e) => e.message).join('\n'));
  if (cv.report.errors.length > 0 && !opts.force) {
    throw new ReelsError('config.errors', `project.json has ${cv.report.errors.length} error(s):\n${cv.report.errors.map((e) => `  - ${e.path ? `${e.path}: ` : ''}${e.message}`).join('\n')}`, 'Fix them (reels validate-config) before rendering.');
  }
  const config = cv.config;
  const all = variantLanguages(config);
  const languages = opts.languages && opts.languages.length > 0 && !opts.languages.includes('all') ? opts.languages : all;
  for (const l of languages) if (!all.includes(l)) throw new ReelsError('render.language', `Language "${l}" is not in the project's languages (${all.join(', ')})`);
  const outputDir = join(opts.projectDir, opts.preview ? 'previews' : 'output');
  mkdirSync(outputDir, { recursive: true });

  const ctx = await prepareRender(opts.projectDir, { cwd: opts.cwd, log, languages });
  const multi = all.length > 1;
  const variants: RenderedVariant[] = [];
  const validations: Record<string, unknown> = {};
  const platforms = config.platforms.map((p) => getPlatform(p));
  for (const lang of languages) {
    const v = await renderVariant(ctx, lang, opts, outputDir, multi);
    if (!opts.skipValidation) {
      log(`Validating ${v.video}…`);
      const quality = QUALITY[opts.quality ?? config.output.quality];
      const expectAudio = Boolean(config.audio.music) || Boolean(config.audio.voiceover[lang]?.file) || (config.audio.voiceover[lang]?.segments.some((s) => s.file) ?? false);
      const out = await validateOutput(join(outputDir, v.video), {
        width: Math.round(config.format.width * quality.scale),
        height: Math.round(config.format.height * quality.scale),
        fps: config.format.fps,
        durationSeconds: v.durationSeconds,
        expectAudio,
        platforms,
      }, join(opts.projectDir, 'previews', 'frames', lang));
      v.report.merge(out.report);
      if (quality.scale !== 1) v.report.warn('render.draft', `Draft render at ${Math.round(quality.scale * 100)}% resolution; render with --quality high for publishing`);
      const required = [...REQUIRED_OUTPUT_CHECKS, 'layout.probe'];
      v.validationStatus = v.report.status(required);
      validations[lang] = { video: v.video, frames: out.frames, contactSheet: out.contactSheet, ...v.report.toJSON(required) };
    }
    variants.push(v);
  }

  const validationFile = opts.skipValidation ? null : join(outputDir, 'validation.json');
  if (validationFile) {
    const statuses = variants.map((v) => v.validationStatus);
    const overall = statuses.includes('failed') || cv.report.errors.length > 0 ? 'failed' : statuses.includes('incomplete') ? 'incomplete' : 'passed';
    writeFileSync(validationFile, JSON.stringify({ projectId: config.id, validatedAt: new Date().toISOString(), status: overall, config: cv.report.toJSON(), variants: validations }, null, 2) + '\n', 'utf8');
  }
  const metadataFile = join(outputDir, 'metadata.json');
  writeFileSync(
    metadataFile,
    JSON.stringify(
      {
        projectId: config.id,
        title: config.meta.title ?? null,
        renderedAt: new Date().toISOString(),
        quality: opts.quality ?? config.output.quality,
        format: config.format,
        platforms: config.platforms,
        brandProfile: ctx.brand?.id ?? null,
        engine: { remotion: (await import('remotion')).VERSION, node: process.version, platform: `${process.platform}-${process.arch}` },
        variants: variants.map(({ report: _r, ...rest }) => rest),
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );
  const manifestFile = opts.preview ? null : writePublishManifest(outputDir, config, variants);
  return { outputDir, variants, configReport: cv.report, validationFile, metadataFile, manifestFile };
}

/** Renders single frames (PNG) for quick inspection without encoding a video. */
export async function renderStills(opts: { projectDir: string; language?: string; frames?: number[]; scene?: string; cwd?: string; log?: (m: string) => void }): Promise<string[]> {
  const ctx = await prepareRender(opts.projectDir, { cwd: opts.cwd, log: opts.log, languages: opts.language ? [opts.language] : undefined });
  const { renderStill, selectComposition } = await import('@remotion/renderer');
  const language = opts.language ?? ctx.config.language;
  const { props } = buildRenderProps({ config: ctx.config, projectDir: opts.projectDir, language, brand: ctx.brand, brandDir: ctx.brandDir, media: ctx.media, onlyScene: opts.scene ?? null });
  const inputProps = props as unknown as Record<string, unknown>;
  const binariesDirectory = remotionBinariesDir();
  const composition = await selectComposition({ serveUrl: ctx.serveUrl, id: 'Reel', inputProps, binariesDirectory, logLevel: 'error' });
  const frames = opts.frames && opts.frames.length > 0 ? opts.frames : sceneMidFrames(props);
  const dir = join(opts.projectDir, 'previews', 'stills', language);
  mkdirSync(dir, { recursive: true });
  const out: string[] = [];
  for (const f of frames) {
    const frame = Math.max(0, Math.min(composition.durationInFrames - 1, f));
    const file = join(dir, `${opts.scene ? `${opts.scene}-` : ''}frame-${String(frame).padStart(5, '0')}.png`);
    const tmp = `${file}.tmp.png`;
    await renderStill({ serveUrl: ctx.serveUrl, composition, inputProps, output: tmp, frame, imageFormat: 'png', binariesDirectory, logLevel: 'error', overwrite: true });
    if (existsSync(file)) rmSync(file);
    renameSync(tmp, file);
    out.push(file);
  }
  return out;
}

export function sceneMidFrames(props: ReelRenderProps): number[] {
  return props.timings.map((t) => t.from + Math.round(t.durationInFrames * 0.62));
}
