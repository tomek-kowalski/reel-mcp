import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BrandProfile, MediaInfo, RecordingTimeline, ReelRenderProps, ResolvedBrand, ResolvedFont, ResolvedScene, VideoConfig } from '../schemas/index.ts';
import { collectAssetRefs, resolveRef } from './assets.ts';
import { cuesForLanguage } from './captions.ts';
import { resolveLocalized } from './localize.ts';
import { effectiveSafeZone } from './platforms.ts';
import { toPosix } from '../deps/paths.ts';
import { planTimeline, secondsToFrames } from './timing.ts';

/** A file to place into the render bundle's public directory. */
export interface StagedFile {
  file: string;
  publicPath: string;
}

const NEUTRAL_BRAND: BrandProfile = {
  schemaVersion: 1,
  id: 'neutral',
  companyName: '',
  logos: {},
  colors: { primary: '#6C5CE7', secondary: '#00B8D9', background: '#0B0F19', text: '#FFFFFF' },
  typography: { uppercaseHeadings: false, letterSpacing: -0.01 },
  backgrounds: [],
  animation: { energy: 'balanced', defaultTransition: 'slide', cornerRadius: 28 },
  tone: { description: '', do: [], dont: [] },
  defaultLanguage: 'en',
  ctas: {},
  social: {},
  hashtags: {},
  intro: { enabled: false, style: 'logo-reveal', duration: 1.5 },
  outro: { enabled: true, showHandles: true, showWebsite: true, duration: 2.5 },
  assets: {},
  facts: [],
};

const SYSTEM_STACK = 'Inter, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif';

export function resolveBrand(profile: BrandProfile | null, brandDir: string | null, staged: StagedFile[]): ResolvedBrand {
  const b = profile ?? NEUTRAL_BRAND;
  const stage = (ref: string | undefined): string | null => {
    if (!ref) return null;
    if (ref.startsWith('https://')) return ref;
    if (!brandDir) return null;
    const file = join(brandDir, ref);
    if (!existsSync(file)) return null;
    const publicPath = `brand/${b.id}/${toPosix(ref)}`;
    staged.push({ file, publicPath });
    return publicPath;
  };
  const font = (f: BrandProfile['typography']['heading'], weight: number): ResolvedFont =>
    f ? { family: f.family, src: stage(f.src), weight: f.weight, fallback: f.fallback } : { family: 'system-ui', src: null, weight, fallback: SYSTEM_STACK };
  const c = b.colors;
  const handles = Object.entries(b.social)
    .filter(([, v]) => typeof v === 'string' && v.length > 0)
    .map(([network, handle]) => ({ network, handle: handle as string }));
  return {
    id: b.id,
    companyName: b.companyName,
    website: b.website ?? null,
    colors: {
      primary: c.primary,
      secondary: c.secondary,
      accent: c.accent ?? c.secondary,
      background: c.background,
      surface: c.surface ?? 'rgba(255,255,255,0.08)',
      text: c.text,
      mutedText: c.mutedText ?? 'rgba(255,255,255,0.72)',
    },
    logos: { primary: stage(b.logos.primary), light: stage(b.logos.light), dark: stage(b.logos.dark), icon: stage(b.logos.icon) },
    headingFont: font(b.typography.heading, 800),
    bodyFont: font(b.typography.body, 500),
    uppercaseHeadings: b.typography.uppercaseHeadings,
    letterSpacing: b.typography.letterSpacing,
    cornerRadius: b.animation.cornerRadius,
    energy: b.animation.energy,
    defaultTransition: b.animation.defaultTransition,
    backgrounds: b.backgrounds,
    handles,
  };
}

/**
 * Applies brand defaults that change timing (default transition, energy) so validation, rendering
 * and output checks all compute the same duration.
 */
export function withBrandDefaults(config: VideoConfig, brand: BrandProfile | null): VideoConfig {
  const energy = config.energy ?? brand?.animation.energy ?? 'balanced';
  const brandTransition = brand?.animation.defaultTransition ?? NEUTRAL_BRAND.animation.defaultTransition;
  const transition =
    config.transition ?? (brandTransition !== 'none' ? { type: brandTransition, duration: energy === 'dynamic' ? 0.4 : energy === 'calm' ? 0.7 : 0.5, direction: 'from-right' as const } : undefined);
  return { ...config, energy, transition };
}

export interface BuildPropsInput {
  config: VideoConfig;
  projectDir: string;
  language: string;
  brand: BrandProfile | null;
  brandDir: string | null;
  media: Record<string, MediaInfo>;
  layoutProbe?: boolean;
  onlyScene?: string | null;
  /** Override format (draft renders at lower resolution keep the layout by scaling). */
  scale?: number;
}

/** Builds the composition input props for one language variant, plus the files to stage. */
export function buildRenderProps(input: BuildPropsInput): { props: ReelRenderProps; staged: StagedFile[] } {
  const { config, projectDir, language } = input;
  const staged: StagedFile[] = [];
  const brand = resolveBrand(input.brand, input.brandDir, staged);
  const fps = config.format.fps;

  const assets: Record<string, string> = {};
  const addRef = (ref: string) => {
    if (assets[ref]) return;
    const r = resolveRef(ref, projectDir, config.assets);
    assets[ref] = r.publicPath;
    if (r.file) staged.push({ file: r.file, publicPath: r.publicPath });
  };
  const timelines: Record<string, RecordingTimeline> = {};
  for (const { ref, expect } of collectAssetRefs(config)) {
    if (expect.includes('timeline')) {
      const r = resolveRef(ref, projectDir, config.assets);
      if (r.file && existsSync(r.file)) timelines[ref] = JSON.parse(readFileSync(r.file, 'utf8')) as RecordingTimeline;
      continue;
    }
    addRef(ref);
    // Recordings carry a timeline (cursor positions, clicks) next to the video.
    const tl = ref.replace(/\.mp4$/, '.timeline.json');
    if (tl !== ref && !timelines[ref]) {
      const r = resolveRef(tl, projectDir, config.assets);
      if (r.file && existsSync(r.file)) timelines[ref] = JSON.parse(readFileSync(r.file, 'utf8')) as RecordingTimeline;
    }
  }

  // Duration-related defaults derived from the brand.
  const effective = withBrandDefaults(config, input.brand);
  const energy = effective.energy ?? 'balanced';
  const plan = planTimeline(effective);
  const total = plan.durationSeconds;

  let scenes = resolveLocalized(config.scenes, language, config.language) as ResolvedScene[];
  let timings = plan.timings;
  let transitions = plan.transitions;
  let durationInFrames = plan.durationInFrames;
  if (input.onlyScene) {
    const idx = scenes.findIndex((s) => s.id === input.onlyScene);
    if (idx === -1) throw new Error(`Scene "${input.onlyScene}" not found`);
    scenes = [scenes[idx]!];
    const t = plan.timings[idx]!;
    timings = [{ ...t, index: 0, from: 0, transitionOutFrames: 0 }];
    transitions = [null];
    durationInFrames = t.durationInFrames;
  }

  const music = config.audio.music
    ? {
        src: assets[config.audio.music.source]!,
        volume: config.audio.music.volume,
        startFromFrames: secondsToFrames(config.audio.music.startFrom, fps),
        fadeInFrames: secondsToFrames(config.audio.music.fadeIn, fps),
        fadeOutFrames: secondsToFrames(config.audio.music.fadeOut, fps),
        loop: config.audio.music.loop,
        duckingVolume: config.audio.music.ducking.enabled ? config.audio.music.ducking.volume : null,
        duckingRampFrames: secondsToFrames(config.audio.music.ducking.rampSeconds, fps),
        gain: Math.pow(10, (config.audio.music.gainDb ?? 0) / 20),
      }
    : null;

  const vo = config.audio.voiceover[language];
  const voiceover: ReelRenderProps['audio']['voiceover'] = [];
  if (vo) {
    const gain = Math.pow(10, (vo.gainDb ?? 0) / 20);
    if (vo.file) {
      const info = input.media[assets[vo.file]!];
      voiceover.push({ src: assets[vo.file]!, fromFrame: 0, durationInFrames: info?.durationSeconds ? secondsToFrames(info.durationSeconds, fps) : null, volume: vo.volume * gain });
    }
    for (const seg of vo.segments) {
      if (!seg.file) continue;
      const info = input.media[assets[seg.file]!];
      const d = seg.duration ?? info?.durationSeconds ?? null;
      voiceover.push({ src: assets[seg.file]!, fromFrame: secondsToFrames(seg.start, fps), durationInFrames: d ? secondsToFrames(d, fps) : null, volume: vo.volume * gain });
    }
  }

  const cover = config.output.cover;
  const props: ReelRenderProps = {
    projectId: config.id,
    language,
    width: config.format.width,
    height: config.format.height,
    fps,
    durationInFrames,
    scenes,
    timings,
    transitions,
    background: config.background,
    brand,
    typography: config.typography,
    energy,
    safeZone: effectiveSafeZone(config.platforms, config.safeZone),
    captions: {
      enabled: config.captions.enabled,
      burnIn: config.captions.burnIn,
      style: config.captions.style,
      cues: input.onlyScene ? [] : cuesForLanguage(config, language, total),
    },
    audio: {
      music,
      voiceover,
      duck: scenes.flatMap((s, i) => (s.type === 'video-clip' && (s.props as { muted?: boolean }).muted === false ? [{ fromFrame: timings[i]!.from, toFrame: timings[i]!.from + timings[i]!.durationInFrames }] : [])),
    },
    assets,
    media: input.media,
    timelines,
    globalOverlays: [],
    layoutProbe: input.layoutProbe ?? false,
    onlyScene: input.onlyScene ?? null,
    cover: {
      title: cover.title ? (resolveLocalized(cover.title, language, config.language) as string) : null,
      background: cover.background ?? null,
    },
  };
  // De-duplicate staged files.
  const seen = new Set<string>();
  return { props, staged: staged.filter((s) => (seen.has(s.publicPath) ? false : (seen.add(s.publicPath), true))) };
}
