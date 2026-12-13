import { createHash } from 'node:crypto';
import type { BrandProfile, SceneInput, Transition, VideoConfigInput } from '../schemas/index.ts';
import { videoConfigSchema, type VideoConfig } from '../schemas/index.ts';
import { fitDurations, planTimeline } from '../render/timing.ts';
import type { Asset } from '../assets/types.ts';
import type { Brief } from './brief.ts';

export interface PlanInput {
  brief: Brief;
  language: 'pl' | 'en' | 'de';
  assets: Map<string, Asset>;
  brand: BrandProfile | null;
  /** File path of the music track (built-in mood or user asset), or null for silence. */
  music: { file: string; license: string } | null;
  narration: { file: string; durationSeconds: number } | null;
}

export interface Plan {
  config: VideoConfig;
  /** Asset ids referenced by the config, mapped to project-relative paths. */
  files: Map<string, string>;
  durationSeconds: number;
  notes: string[];
}

type Style = Brief['style'];

/** Deterministic pseudo-random sequence from the brief, so re-renders look the same. */
function seeded(seed: string): () => number {
  let h = createHash('sha256').update(seed).digest().readUInt32LE(0);
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 10_000) / 10_000;
  };
}

const ANIMATIONS: Record<Style, Array<'fade' | 'blur-in' | 'mask' | 'slide-up' | 'spring-pop' | 'stagger' | 'typewriter' | 'reveal'>> = {
  calm: ['blur-in', 'fade', 'mask'],
  balanced: ['slide-up', 'mask', 'reveal', 'stagger'],
  dynamic: ['spring-pop', 'stagger', 'typewriter', 'slide-up'],
};

const TRANSITIONS: Record<Style, Array<Transition['type']>> = {
  calm: ['fade', 'wipe', 'fade'],
  balanced: ['slide', 'fade', 'zoom', 'wipe'],
  dynamic: ['slide', 'zoom', 'flip', 'slide', 'wipe'],
};

const DIRECTIONS: Array<Transition['direction']> = ['from-right', 'from-bottom', 'from-left', 'from-top'];

const TRANSITION_SECONDS: Record<Style, number> = { calm: 0.7, balanced: 0.5, dynamic: 0.35 };
const PER_PHOTO: Record<Style, number> = { calm: 2.4, balanced: 1.9, dynamic: 1.4 };

/** Picks the most "emphasisable" word of a headline (longest word with letters). */
export function emphasisWord(text: string): string[] {
  const words = text.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')).filter((w) => w.length >= 4);
  if (words.length === 0) return [];
  return [words.reduce((a, b) => (b.length > a.length ? b : a))];
}

function relPath(a: Asset): string {
  const ext = a.file.slice(a.file.lastIndexOf('.')).toLowerCase();
  return `assets/${a.id}${ext}`;
}

/**
 * Turns a brief into a complete video configuration: scene order, scene types, animations,
 * transitions, durations, background, logo, music and captions — all decided here so the user
 * never has to.
 */
export function planReel(input: PlanInput): Plan {
  const { brief, assets, language } = input;
  const rnd = seeded(`${brief.title}|${brief.headline}|${brief.style}`);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length) % arr.length]!;
  const notes: string[] = [];
  const files = new Map<string, string>();
  const take = (id: string | undefined, kind?: Asset['kind']): string | null => {
    if (!id) return null;
    const a = assets.get(id);
    if (!a) {
      notes.push(`missing-asset:${id}`);
      return null;
    }
    if (kind && a.kind !== kind) {
      notes.push(`wrong-kind:${id}`);
      return null;
    }
    const rel = relPath(a);
    files.set(id, rel);
    return rel;
  };

  const style = brief.style;
  const photos = brief.photos.map((id) => take(id, 'image')).filter((p): p is string => p !== null);
  const clips = brief.clips.map((id) => ({ id, path: take(id, 'video') })).filter((c): c is { id: string; path: string } => c.path !== null);
  const recording = take(brief.websiteRecording, 'video');
  const logo = take(brief.logo, 'image');
  const hasLogo = Boolean(logo || input.brand?.logos.light || input.brand?.logos.primary);
  if (photos.length === 0 && clips.length === 0 && !recording) notes.push('no-media');

  const scenes: SceneInput[] = [];
  const keyPoints = [...brief.keyPoints];
  const dur: number[] = [];
  const push = (scene: SceneInput, seconds: number) => {
    scenes.push(scene);
    dur.push(seconds);
  };

  // 1. Hook: headline over the hero photo (or kinetic type on the brand background).
  const hero = photos[0] ?? null;
  push(
    {
      id: 'hook',
      type: 'hook',
      duration: 3,
      props: {
        text: brief.headline,
        ...(brief.subheadline && photos.length === 0 ? { subtext: brief.subheadline } : {}),
        emphasis: emphasisWord(brief.headline),
        animation: pick(ANIMATIONS[style]),
        layout: hero ? pick(['center', 'top', 'bottom'] as const) : 'center',
        ...(hero ? { media: { source: hero, fit: 'cover', startFrom: 0, playbackRate: 1, muted: true } } : {}),
      },
    },
    style === 'dynamic' ? 2.4 : 3,
  );

  // 2. Product introduction with a second photo (or the hero) in a floating frame.
  const introPhoto = photos[1] ?? hero;
  if (introPhoto) {
    push(
      {
        id: 'product',
        type: 'product-intro',
        duration: 3,
        props: { name: brief.subject, ...(brief.subheadline ? { tagline: brief.subheadline } : {}), image: introPhoto, mockup: 'none', animation: pick(ANIMATIONS[style]) },
      },
      3.2,
    );
  }

  // 3. Video clips the user supplied.
  clips.forEach((c, i) => {
    const a = assets.get(c.id)!;
    const portrait = (a.height ?? 0) > (a.width ?? 0);
    const seconds = Math.min(Math.max(2.5, a.durationSeconds ?? 4), 7);
    push(
      {
        id: `clip-${i + 1}`,
        type: 'product-demo',
        duration: seconds,
        props: { source: c.path, mockup: portrait ? 'phone' : 'none', tilt: style !== 'calm', ...(keyPoints.length > 0 ? { caption: keyPoints.shift()! } : {}), zoom: [] },
      },
      seconds,
    );
  });

  // 4. Website demonstration.
  if (recording) {
    const a = assets.get(brief.websiteRecording!)!;
    const portrait = (a.height ?? 0) > (a.width ?? 0);
    push(
      {
        id: 'website',
        type: 'website-demo',
        duration: 6,
        props: { source: recording, mockup: portrait ? 'phone' : 'browser', ...(brief.website ? { url: brief.website.replace(/^https?:\/\//, '') } : {}), tilt: style === 'dynamic', zoom: [] },
      },
      Math.min(8, Math.max(4, a.durationSeconds ?? 6)),
    );
  }

  // 5. Gallery of the remaining photos, each optionally captioned with a selling point.
  const rest = photos.slice(introPhoto === hero ? 1 : 2);
  const galleryPhotos = rest.length > 0 ? rest.slice(0, 6) : [];
  if (galleryPhotos.length > 0) {
    const captionCount = Math.min(galleryPhotos.length, Math.max(0, keyPoints.length - 2));
    const images = galleryPhotos.map((source, i) => ({ source, ...(i < captionCount ? { caption: keyPoints.shift()! } : {}) }));
    const layout = style === 'calm' ? 'ken-burns' : style === 'dynamic' ? 'carousel' : pick(['stack', 'ken-burns', 'carousel'] as const);
    push({ id: 'gallery', type: 'gallery', duration: 4, props: { images, layout } }, PER_PHOTO[style] * images.length + 0.4);
  }

  // 6. Selling points.
  if (keyPoints.length > 0) {
    const layout = keyPoints.length === 4 ? 'grid' : keyPoints.length <= 3 ? 'cards' : 'list';
    push({ id: 'features', type: 'features', duration: 4, props: { items: keyPoints.splice(0), layout, animation: 'stagger' } }, 1.6 + 1.1 * brief.keyPoints.length);
  }

  // 7. Call to action with logo and website.
  push(
    {
      id: 'cta',
      type: 'cta',
      duration: 3.5,
      props: { text: brief.callToAction, ...(brief.website ? { url: brief.website.replace(/^https?:\/\//, '').replace(/\/$/, '') } : {}), animation: 'spring-pop', showLogo: hasLogo },
    },
    3.6,
  );

  // Text scenes get the user's photos as a soft, dimmed backdrop so the video feels coherent.
  const backdrops = photos.length > 0 ? [...photos].reverse() : [];
  let bi = 0;
  for (const s of scenes) {
    if ((s.type === 'features' || s.type === 'cta') && backdrops.length > 0) {
      s.background = { type: 'image', source: backdrops[bi++ % backdrops.length]!, fit: 'cover', kenBurns: true, dim: 0.62, blur: 14 };
    }
  }

  // Transitions: varied, deterministic.
  const pool = TRANSITIONS[style];
  scenes.forEach((s, i) => {
    if (i === scenes.length - 1) return;
    s.transition = { type: pool[i % pool.length]!, duration: TRANSITION_SECONDS[style], direction: pick(DIRECTIONS) };
  });

  // Logo bug on media scenes when a logo exists.
  if (logo) {
    for (const s of scenes) {
      if (s.type === 'product-intro' || s.type === 'gallery' || s.type === 'product-demo') s.overlays = [{ type: 'image', source: logo, position: 'top-left', width: 0.2, from: 0 }];
    }
  }

  scenes.forEach((s, i) => (s.duration = Math.round(dur[i]! * 100) / 100));

  const doc: VideoConfigInput = {
    schemaVersion: 1,
    id: 'reel',
    meta: { title: brief.title, objective: brief.instruction.slice(0, 500), sources: [] },
    language,
    platforms: ['instagram', 'facebook'],
    format: { width: 1080, height: 1920, fps: 30 },
    background: { type: 'brand' },
    energy: style,
    scenes,
    audio: {
      ...(input.music ? { music: { source: 'assets/music' + input.music.file.slice(input.music.file.lastIndexOf('.')), license: input.music.license, volume: 0.55 } } : {}),
      ...(input.narration ? { voiceover: { [language]: { segments: [{ start: 0.4, text: brief.narration ?? '', file: 'assets/narration.wav', duration: input.narration.durationSeconds }] } } } : {}),
    },
    captions: { enabled: Boolean(input.narration), burnIn: Boolean(input.narration) && brief.subtitles, fromVoiceover: true },
    output: { quality: 'high', fileName: 'reel' },
    social: {
      [language]: {
        instagram: { caption: brief.instagramDescription, hashtags: brief.hashtags },
        facebook: { caption: brief.facebookDescription, hashtags: brief.hashtags.slice(0, 5) },
      },
    },
  };

  let config = videoConfigSchema.parse(doc);
  // Target length: what the user asked for, otherwise what the content needs within 15–30 s.
  const natural = planTimeline(config).durationSeconds;
  let target = brief.targetSeconds ?? Math.min(30, Math.max(15, natural));
  // Narration must fit: the video is never cut shorter than the voice.
  if (input.narration) target = Math.max(target, Math.ceil(input.narration.durationSeconds + 1.2));
  if (Math.abs(target - natural) > 0.05) {
    const fitted = fitDurations(config, target, style === 'dynamic' ? 1 : 1.4);
    config = videoConfigSchema.parse({ ...doc, scenes: scenes.map((s, i) => ({ ...s, duration: fitted[i]! })) });
  }
  return { config, files, durationSeconds: planTimeline(config).durationSeconds, notes };
}
