import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recordProject } from '../../../recorder/src/record.ts';
import { resolveRef } from '../assets.ts';
import { prepareRender, renderProject, renderStills, type Quality } from '../render.ts';
import { buildRenderProps, withBrandDefaults } from '../render-props.ts';
import { loadBrand } from '../brand-store.ts';
import type { BrandProfile } from '../../../schemas/src/index.ts';
import { variantLanguages } from '../localize.ts';
import { analyzeAudio, normalizationGainDb } from '../media-analysis.ts';
import { ffprobe } from '../ffmpeg.ts';
import { getPlatform } from '../platforms.ts';
import { enginePath, resolveProjectDir } from '../paths.ts';
import { loadProject, outputFileNames, saveProject } from '../project.ts';
import { ReelsError } from '../report.ts';
import { loadTtsProvider, voiceoverDir } from '../tts.ts';
import { planTimeline } from '../timing.ts';
import { REQUIRED_OUTPUT_CHECKS, validateOutput } from '../validate-output.ts';
import { formatReportText } from './project.ts';
import type { Cli } from './types.ts';

export async function cmdRecord(cli: Cli): Promise<void> {
  const dir = resolveProjectDir(cli.need(0, 'project'), cli.cwd);
  const { config } = loadProject(dir);
  const only = cli.str('only')?.split(',');
  const results = await recordProject(config.recordings, dir, { only, force: cli.flag('force'), log: cli.log, fps: config.format.fps });
  cli.out(results, results.map((r) => `${r.cached ? 'Reused' : 'Recorded'} ${r.id}: ${r.video} (${r.durationSeconds.toFixed(2)} s, ready after ${r.readinessMs} ms)${r.warnings.length ? `\n  warnings: ${r.warnings.join('; ')}` : ''}${r.blockedRequests.length ? `\n  blocked ${r.blockedRequests.length} mutating/denied request(s)` : ''}`).join('\n'));
}

export async function cmdRender(cli: Cli, preview = false): Promise<void> {
  const dir = resolveProjectDir(cli.need(0, 'project'), cli.cwd);
  const languages = cli.str('lang')?.split(',');
  const quality = (cli.str('quality') ?? (preview ? 'draft' : undefined)) as Quality | undefined;
  if (quality && !['draft', 'standard', 'high'].includes(quality)) throw new ReelsError('cli.quality', '--quality must be draft, standard or high');
  const result = await renderProject({
    projectDir: dir,
    languages,
    quality,
    preview,
    force: cli.flag('force'),
    skipCover: cli.flag('no-cover'),
    skipValidation: cli.flag('no-validate'),
    scene: cli.str('scene'),
    cwd: cli.cwd,
    log: cli.log,
    concurrency: cli.num('concurrency') ?? null,
  });
  const lines = [`Output: ${result.outputDir}`];
  for (const v of result.variants) {
    lines.push(`  ${v.language}: ${v.video}  [validation ${v.validationStatus.toUpperCase()}]  ${v.durationSeconds.toFixed(2)} s`);
    if (v.cover) lines.push(`      cover ${v.cover}`);
    if (v.subtitles) lines.push(`      subtitles ${v.subtitles}`);
    for (const [p, f] of Object.entries(v.descriptions)) lines.push(`      ${p} ${f}`);
    for (const i of v.report.errors) lines.push(`      ERROR ${i.message}`);
    for (const i of v.report.warnings) lines.push(`      WARN  ${i.message}`);
  }
  if (result.validationFile) lines.push(`Validation report: ${result.validationFile}`);
  if (result.manifestFile) lines.push(`Publish manifest (approval required): ${result.manifestFile}`);
  cli.out({ outputDir: result.outputDir, validationFile: result.validationFile, metadataFile: result.metadataFile, manifestFile: result.manifestFile, variants: result.variants.map(({ report, ...v }) => ({ ...v, errors: report.errors, warnings: report.warnings })) }, lines.join('\n'));
  if (result.variants.some((v) => v.validationStatus !== 'passed')) cli.exitCode = 1;
}

export async function cmdStills(cli: Cli): Promise<void> {
  const dir = resolveProjectDir(cli.need(0, 'project'), cli.cwd);
  const frames = cli.str('frames')?.split(',').map(Number);
  const files = await renderStills({ projectDir: dir, language: cli.str('lang'), frames, scene: cli.str('scene'), cwd: cli.cwd, log: cli.log });
  cli.out({ files }, files.join('\n'));
}

export async function cmdPreview(cli: Cli): Promise<void> {
  const dir = resolveProjectDir(cli.need(0, 'project'), cli.cwd);
  const language = cli.str('lang');
  const ctx = await prepareRender(dir, { cwd: cli.cwd, log: cli.log, languages: language ? [language] : undefined });
  const { props } = buildRenderProps({ config: ctx.config, projectDir: dir, language: language ?? ctx.config.language, brand: ctx.brand, brandDir: ctx.brandDir, media: ctx.media, onlyScene: cli.str('scene') ?? null });
  const propsFile = join(dir, '.cache', 'studio-props.json');
  writeFileSync(propsFile, JSON.stringify(props), 'utf8');
  const entry = existsSync(join(dir, '.cache', 'entry.tsx')) ? join(dir, '.cache', 'entry.tsx') : enginePath('renderer', 'src', 'index.ts');
  const port = cli.str('port') ?? '3123';
  const cliJs = join(enginePath('node_modules', '@remotion', 'cli', 'remotion-cli.js'));
  const args = [cliJs, 'studio', entry, `--props=${propsFile}`, `--public-dir=${ctx.publicDir}`, `--port=${port}`];
  if (cli.flag('no-open')) args.push('--no-open');
  cli.log(`Starting Remotion Studio on http://localhost:${port} (Ctrl+C to stop). Composition "Reel"; props from ${propsFile}`);
  const child = spawn(process.execPath, args, { cwd: enginePath(), stdio: 'inherit' });
  await new Promise<void>((res) => child.on('close', () => res()));
}

export async function cmdValidate(cli: Cli): Promise<void> {
  const dir = resolveProjectDir(cli.need(0, 'project'), cli.cwd);
  const { config } = loadProject(dir);
  const langs = cli.str('lang')?.split(',') ?? variantLanguages(config);
  const multi = variantLanguages(config).length > 1;
  let brand: BrandProfile | null;
  try {
    brand = config.brandProfile ? loadBrand(config.brandProfile, cli.cwd).profile : null;
  } catch {
    brand = null; // unknown brand: validate-config reports it
  }
  const plan = planTimeline(withBrandDefaults(config, brand));
  const results: Record<string, unknown> = {};
  let failed = false;
  for (const lang of langs) {
    const file = cli.str('file') ? join(cli.cwd, cli.str('file')!) : join(dir, 'output', outputFileNames(config, lang, multi).video);
    const r = await validateOutput(file, {
      width: config.format.width,
      height: config.format.height,
      fps: config.format.fps,
      durationSeconds: plan.durationSeconds,
      expectAudio: Boolean(config.audio.music) || Boolean(config.audio.voiceover[lang]),
      platforms: config.platforms.map((p) => getPlatform(p)),
    }, join(dir, 'previews', 'frames', lang));
    // Layout is measured during rendering; the standalone validator cannot re-measure it.
    r.report.check({ id: 'layout.probe', label: 'Text layout measured in the browser', status: 'skipped', detail: 'only measured during "reels render"' });
    const json = { file, frames: r.frames, contactSheet: r.contactSheet, ...r.report.toJSON(REQUIRED_OUTPUT_CHECKS) };
    results[lang] = json;
    if (json.status !== 'passed') failed = true;
  }
  mkdirSync(join(dir, 'output'), { recursive: true });
  writeFileSync(join(dir, 'output', 'validation-standalone.json'), JSON.stringify(results, null, 2) + '\n');
  cli.out(results, Object.entries(results).map(([l, j]) => `[${l}] ${formatReportText(j as Record<string, unknown>)}`).join('\n\n'));
  if (failed) cli.exitCode = 1;
}

/** Measures loudness of music/voice-over and stores normalization gains in project.json. */
export async function cmdAudio(cli: Cli): Promise<void> {
  const sub = cli.need(0, 'analyze|normalize');
  const dir = resolveProjectDir(cli.need(1, 'project'), cli.cwd);
  const { config, raw } = loadProject(dir);
  const target = config.audio.targetLufs;
  const report: Record<string, unknown> = {};
  const doc = structuredClone(raw) as { audio?: { music?: Record<string, unknown>; voiceover?: Record<string, Record<string, unknown>> } };
  if (config.audio.music) {
    const a = resolveRef(config.audio.music.source, dir, config.assets);
    const st = await analyzeAudio(a.file!);
    // Music sits under narration: aim 6 dB below the target.
    const gain = normalizationGainDb(st, target - 6);
    report.music = { ...st, suggestedGainDb: gain };
    if (sub === 'normalize') doc.audio!.music!.gainDb = gain;
  }
  for (const [lang, vo] of Object.entries(config.audio.voiceover)) {
    const files = [vo.file, ...vo.segments.map((s) => s.file)].filter(Boolean) as string[];
    if (files.length === 0) continue;
    const stats = [];
    for (const f of files) stats.push(await analyzeAudio(resolveRef(f, dir, config.assets).file!));
    const loudest = stats.reduce((a, b) => ((a.integratedLufs ?? a.rmsDb) > (b.integratedLufs ?? b.rmsDb) ? a : b));
    const gain = normalizationGainDb(loudest, target);
    report[`voiceover.${lang}`] = { files: files.length, loudest, suggestedGainDb: gain };
    if (sub === 'normalize') doc.audio!.voiceover![lang]!.gainDb = gain;
  }
  if (sub === 'normalize') saveProject(dir, doc as Record<string, unknown>, 'audio-normalize');
  cli.out(report, Object.entries(report).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n') || 'No audio in this project.');
}

/** Synthesizes voice-over segments with the configured TTS provider (never without one). */
export async function cmdTts(cli: Cli): Promise<void> {
  const dir = resolveProjectDir(cli.need(0, 'project'), cli.cwd);
  const provider = loadTtsProvider(cli.cwd);
  if (!provider) throw new ReelsError('tts.none', 'No TTS provider configured', 'Create .reels/tts.json (see documentation/audio-and-tts.md) or supply recorded narration files. Voice-over is never invented.');
  const { config, raw } = loadProject(dir);
  const doc = structuredClone(raw) as { audio: { voiceover: Record<string, { segments: Array<Record<string, unknown>> }> } };
  const langs = cli.str('lang')?.split(',') ?? Object.keys(config.audio.voiceover);
  const created: string[] = [];
  for (const lang of langs) {
    const vo = config.audio.voiceover[lang];
    if (!vo) continue;
    const outDir = voiceoverDir(dir, lang);
    for (const [i, seg] of vo.segments.entries()) {
      if (seg.file && !cli.flag('force')) continue;
      const rel = `assets/voiceover/${lang}/segment-${String(i + 1).padStart(2, '0')}.${provider.extension}`;
      await provider.synthesize({ text: seg.text, language: lang, outFile: join(outDir, `segment-${String(i + 1).padStart(2, '0')}.${provider.extension}`) });
      const probe = await ffprobe(join(dir, rel));
      doc.audio.voiceover[lang]!.segments[i]!.file = rel;
      doc.audio.voiceover[lang]!.segments[i]!.duration = Number(probe.format.duration);
      created.push(rel);
    }
  }
  saveProject(dir, doc as unknown as Record<string, unknown>, 'tts');
  cli.out({ created }, created.length ? `Synthesized:\n${created.map((c) => `  ${c}`).join('\n')}` : 'Nothing to synthesize.');
}

/** Bundles the compositions without rendering (CI "production build" check). */
export async function cmdBuildCheck(cli: Cli): Promise<void> {
  const { bundle } = await import('@remotion/bundler');
  const { reelsWebpackOverride } = await import('../webpack-override.ts');
  const out = join(tmpdir(), 'reels-build-check');
  const started = Date.now();
  const url = await bundle({ entryPoint: enginePath('renderer', 'src', 'index.ts'), outDir: out, webpackOverride: reelsWebpackOverride(), enableCaching: false });
  const html = readFileSync(join(url, 'index.html'), 'utf8');
  cli.out({ bundle: url, ms: Date.now() - started }, `Bundle OK (${Date.now() - started} ms, ${html.length} bytes index.html): ${url}`);
}
