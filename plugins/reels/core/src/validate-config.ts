import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { VideoConfig } from '../../schemas/src/index.ts';
import { validateAssets } from './assets.ts';
import type { BrandProfile } from '../../schemas/src/index.ts';
import { findBrand, loadBrand } from './brand-store.ts';
import { withBrandDefaults } from './render-props.ts';
import { cuesForLanguage, validateCues } from './captions.ts';
import { resolveLocalized, validateTranslations, variantLanguages } from './localize.ts';
import { getPlatform } from './platforms.ts';
import { formatZodIssues, parseProject, readProjectRaw } from './project.ts';
import { Report, ReelsError } from './report.ts';
import { fitFontSize } from './text-fit.ts';
import { planTimeline, validateTimeline } from './timing.ts';

/** Main text of a scene and its approximate box, for the pre-render overflow heuristic. */
function headlineOf(scene: VideoConfig['scenes'][number]): Array<{ text: unknown; size: number; boxHeight: number }> {
  const p = scene.props as Record<string, unknown>;
  switch (scene.type) {
    case 'hook':
      return [{ text: p.text, size: 104, boxHeight: 520 }];
    case 'title':
      return [{ text: p.title, size: 96, boxHeight: 420 }];
    case 'product-intro':
      return [{ text: p.name, size: 92, boxHeight: 260 }];
    case 'cta':
      return [{ text: p.text, size: 92, boxHeight: 380 }];
    case 'problem-solution':
      return [
        { text: p.problem, size: 80, boxHeight: 420 },
        { text: p.solution, size: 80, boxHeight: 420 },
      ];
    case 'features':
      return ((p.items as unknown[]) ?? []).map((it) => ({ text: typeof it === 'object' && it && 'text' in it ? (it as { text: unknown }).text : it, size: 58, boxHeight: 150 }));
    default:
      return [];
  }
}

export interface ConfigValidation {
  report: Report;
  config: VideoConfig | null;
  durationSeconds: number | null;
}

export function validateConfig(projectDir: string, opts: { cwd?: string; hasTts?: boolean } = {}): ConfigValidation {
  const report = new Report();
  let config: VideoConfig;
  try {
    const parsed = parseProject(readProjectRaw(projectDir));
    config = parsed.config;
    for (const m of parsed.migrated) report.recommend('schema.migrated', `Migrated in memory: ${m}. Run "reels migrate" to save.`);
    report.check({ id: 'config.schema', label: 'project.json schema', status: 'passed' });
  } catch (e) {
    report.error(e instanceof ReelsError ? e.code : 'project.invalid', (e as Error).message);
    report.check({ id: 'config.schema', label: 'project.json schema', status: 'failed' });
    return { report, config: null, durationSeconds: null };
  }

  // Timing uses the brand's default transition, exactly as rendering does.
  let brandProfile: BrandProfile | null = null;
  if (config.brandProfile) {
    try {
      brandProfile = loadBrand(config.brandProfile, opts.cwd ?? process.cwd()).profile;
    } catch {
      brandProfile = null; // reported below
    }
  }
  const timed = withBrandDefaults(config, brandProfile);
  validateTimeline(timed, report);
  const plan = planTimeline(timed);
  const total = plan.durationSeconds;
  report.check({ id: 'config.timing', label: 'Scene timing and transitions', status: report.errors.some((e) => e.code.startsWith('scene.') || e.code.startsWith('transition.')) ? 'failed' : 'passed', measured: { durationSeconds: total } });

  // Platform rules
  for (const pid of config.platforms) {
    const p = getPlatform(pid);
    if (total < p.durationSeconds.min) report.error('duration.too-short', `${p.label}: ${total.toFixed(2)}s is shorter than ${p.durationSeconds.min}s`);
    if (p.durationSeconds.max !== null && total > p.durationSeconds.max) report.error('duration.too-long', `${p.label}: ${total.toFixed(2)}s exceeds ${p.durationSeconds.max}s`);
    else if (total > p.durationSeconds.recommendedMax) report.warn('duration.long', `${p.label}: ${total.toFixed(1)}s is above the recommended ${p.durationSeconds.recommendedMax}s`);
    const ratio = config.format.width / config.format.height;
    if (Math.abs(ratio - p.format.width / p.format.height) > 0.01) report.warn('format.aspect', `${p.label} expects ${p.format.aspectRatio}; project is ${config.format.width}×${config.format.height}`);
    if (config.format.width < p.format.width) report.warn('format.resolution', `${p.label} recommends ${p.format.width}×${p.format.height}; project renders ${config.format.width}×${config.format.height}`);
    if (config.format.fps < p.format.fps.min || config.format.fps > p.format.fps.max) report.error('format.fps', `${p.label} supports ${p.format.fps.min}-${p.format.fps.max} fps; project uses ${config.format.fps}`);
    if (config.safeZone && (config.safeZone.top < p.safeZone.top || config.safeZone.bottom < p.safeZone.bottom)) {
      report.warn('safezone.override', `The safe-zone override is smaller than ${p.label}'s recommended zone; text may sit under the app interface`);
    }
  }
  if (total < 15 || total > 30) report.recommend('duration.default-range', `Duration is ${total.toFixed(1)}s; 15-30 s usually performs best for Reels`);
  report.check({ id: 'config.platform', label: 'Platform requirements', status: report.errors.some((e) => e.code.startsWith('duration.') || e.code.startsWith('format.')) ? 'failed' : 'passed' });

  // Empty texts (left over from templates) would render blank scenes.
  const TEXT_FIELDS = new Set(['text', 'subtext', 'title', 'subtitle', 'eyebrow', 'name', 'tagline', 'caption', 'problem', 'solution', 'quote', 'label', 'button', 'items']);
  const walkEmpty = (v: unknown, path: string, isText: boolean) => {
    if (typeof v === 'string') {
      if (isText && v.trim() === '') report.error('text.empty', 'Text is empty', path);
      return;
    }
    if (Array.isArray(v)) v.forEach((x, i) => walkEmpty(x, `${path}[${i}]`, isText));
    else if (typeof v === 'object' && v !== null) {
      for (const [k, x] of Object.entries(v)) walkEmpty(x, `${path}.${k}`, TEXT_FIELDS.has(k) || (isText && /^[a-z]{2,3}(-[A-Z]{2})?$/.test(k)));
    }
  };
  config.scenes.forEach((s, i) => s.type !== 'custom' && walkEmpty(s.props, `scenes[${i}].props`, false));

  validateTranslations(config, report);
  report.check({ id: 'config.i18n', label: 'Translations', status: report.errors.some((e) => e.code.startsWith('i18n.')) ? 'failed' : 'passed', measured: { languages: variantLanguages(config) } });

  const before = report.errors.length;
  validateAssets(config, projectDir, report);
  report.check({ id: 'config.assets', label: 'Asset references', status: report.errors.length > before ? 'failed' : 'passed' });

  // Brand
  if (config.brandProfile) {
    if (!findBrand(config.brandProfile, opts.cwd ?? process.cwd())) {
      report.error('brand.not-found', `Brand profile "${config.brandProfile}" not found (project, user or bundled)`, 'brandProfile');
    }
  } else report.recommend('brand.none', 'No brand profile selected; neutral default colours are used', 'brandProfile');

  // Custom compositions
  const custom = config.scenes.filter((s) => s.type === 'custom');
  if (custom.length > 0) {
    const index = join(projectDir, 'compositions', 'index.tsx');
    if (!existsSync(index)) report.error('custom.no-registry', 'Custom scenes need compositions/index.tsx exporting `components`', 'scenes');
    else {
      const src = readFileSync(index, 'utf8');
      for (const s of custom) {
        const name = (s.props as { component: string }).component;
        if (!new RegExp(`\\b${name}\\b`).test(src)) report.error('custom.unknown', `compositions/index.tsx does not mention component "${name}"`, `scenes.${s.id}`);
      }
    }
  }

  // Audio
  const langs = variantLanguages(config);
  for (const lang of langs) {
    const vo = config.audio.voiceover[lang];
    if (!vo) continue;
    const missing = vo.segments.filter((s) => !s.file);
    if (!vo.file && missing.length > 0 && !opts.hasTts) {
      report.error('voiceover.no-audio', `Voice-over "${lang}" has ${missing.length} segment(s) without audio and no TTS provider is configured. Supply recordings or configure .reels/tts.json; narration is never invented.`, `audio.voiceover.${lang}`);
    }
    vo.segments.forEach((s, i) => {
      if (s.start >= total) report.error('voiceover.after-end', `Voice-over segment ${i + 1} starts after the video ends`, `audio.voiceover.${lang}.segments[${i}]`);
    });
  }
  if (config.audio.music && /unknown|todo|tbd/i.test(config.audio.music.license)) report.error('music.license', 'Background music needs a real licence statement', 'audio.music.license');

  // Captions
  if (config.captions.enabled) {
    for (const lang of langs) validateCues(cuesForLanguage(config, lang, total), total, lang, report);
  }

  // Layout heuristics per language
  const usableWidth = config.format.width * 0.82;
  for (const lang of langs) {
    const resolved = resolveLocalized(config.scenes, lang, config.language);
    resolved.forEach((scene, i) => {
      for (const h of headlineOf(scene)) {
        if (typeof h.text !== 'string' || !h.text) continue;
        const r = fitFontSize(h.text, { width: usableWidth, height: h.boxHeight }, { min: 40, max: Math.round(h.size * config.typography.scale), language: lang });
        if (r.wordTooLong) report.error('text.word-too-long', `[${lang}] A word in "${h.text}" is too long for the frame even at the minimum size; shorten or hyphenate it`, `scenes[${i}]`);
        else if (!r.fits) report.warn('text.overflow-risk', `[${lang}] "${h.text}" probably does not fit scene "${scene.id}" at a readable size`, `scenes[${i}]`);
      }
    });
  }

  return { report, config, durationSeconds: total };
}

export { formatZodIssues };
