import { createHash } from 'node:crypto';
import type { BrandProfile, SceneInput, Transition, VideoConfigInput } from '../schemas/index.ts';
import { videoConfigSchema, type VideoConfig } from '../schemas/index.ts';
import { fitDurations, planTimeline } from '../render/timing.ts';
import type { Asset } from '../assets/types.ts';
import type { Brief, ClipSpec } from './brief.ts';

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
  /** Files the config references: project-relative path → source file (originals are only read). */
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
    files.set(rel, a.file);
    return rel;
  };

  const style = brief.style;
  const photos = brief.photos.map((id) => take(id, 'image')).filter((p): p is string => p !== null);
  const clipSpecs: ClipSpec[] = brief.clips.map((c) => (typeof c === 'string' ? { id: c } : c));
  const clips = clipSpecs.map((spec) => ({ spec, path: take(spec.id, 'video') })).filter((c): c is { spec: ClipSpec; path: string } => c.path !== null);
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
        ...(hero
          ? { media: { source: hero, fit: 'cover', startFrom: 0, playbackRate: 1, muted: true } }
          : clips[0]
            ? { media: { source: clips[0].path, fit: 'cover', startFrom: assets.get(clips[0].spec.id)?.video?.analysis.bestFrameTime ?? 0, playbackRate: 1, muted: true } }
            : {}),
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

  // 3. The user's video clips: best fragments, framed for vertical, original sound where useful.
  const clipScenes = clips.map((c, i) => buildClipScenes(c.spec, c.path, assets.get(c.spec.id)!, i, { style, narration: Boolean(input.narration), onlyClips: photos.length === 0, clipCount: clips.length, takeCaption: () => (keyPoints.length > 1 || (photos.length === 0 && keyPoints.length > 0) ? keyPoints.shift() : undefined) }));
  // Interleave: first clip right after the intro, the rest after the photo gallery.
  for (const s of clipScenes[0] ?? []) push(s, s.duration);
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

  for (const group of clipScenes.slice(1)) for (const s of group) push(s, s.duration);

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
  const clipStills = clips.flatMap((c) => {
    const k = assets.get(c.spec.id)?.video?.keyframes[0];
    if (!k) return [];
    const rel = `assets/${c.spec.id}-still.jpg`;
    files.set(rel, k.file);
    return [rel];
  });
  const backdrops = photos.length > 0 ? [...photos].reverse() : clipStills;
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
      if (s.type === 'product-intro' || s.type === 'gallery' || s.type === 'product-demo' || s.type === 'video-clip') s.overlays = [{ type: 'image', source: logo, position: 'top-left', width: 0.2, from: 0 }];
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
  // Clips longer than their footage even at half speed are shortened; the closing scene gets the time.
  let spare = 0;
  const adjusted = config.scenes.map((sc) => {
    if (sc.type !== 'video-clip') return sc;
    const total = [...assets.values()].find((a) => a.file === files.get(sc.props.source))?.durationSeconds ?? null;
    if (total && sc.duration * 0.5 > total) {
      const shorter = Math.floor((total / 0.5) * 30) / 30;
      spare += sc.duration - shorter;
      return fitClipToFootage({ ...sc, duration: shorter }, assets, files);
    }
    return fitClipToFootage(sc, assets, files);
  });
  if (spare > 0) adjusted[adjusted.length - 1] = { ...adjusted[adjusted.length - 1]!, duration: Math.round((adjusted[adjusted.length - 1]!.duration + spare) * 1000) / 1000 };
  config = videoConfigSchema.parse({ ...config, scenes: adjusted });
  return { config, files, durationSeconds: planTimeline(config).durationSeconds, notes };
}

const FRAGMENT_SECONDS: Record<Style, number> = { calm: 4.2, balanced: 3.4, dynamic: 2.6 };

/** Chooses framing for footage of a given aspect ratio (never stretches, rarely crops products). */
export function autoFraming(aspect: number, style: Style): 'cover' | 'blur' | 'brand' | 'pan' {
  if (aspect <= 0.7) return 'cover'; // vertical footage fills the reel
  // 16:9: show the whole frame. Cropping/panning is only used on request, because automatic
  // subject detection is not reliable enough to guarantee the product stays in view.
  if (aspect >= 1.5) return style === 'calm' ? 'brand' : 'blur';
  return 'blur'; // square / 4:3: show the whole frame
}

function buildClipScenes(
  spec: ClipSpec,
  path: string,
  a: Asset,
  index: number,
  ctx: { style: Style; narration: boolean; onlyClips: boolean; clipCount: number; takeCaption: () => string | undefined },
): SceneInput[] {
  const total = a.durationSeconds ?? 4;
  const analysis = a.video?.analysis;
  const aspect = a.width && a.height ? a.width / a.height : 9 / 16;
  const keepAudio = spec.keepAudio ?? Boolean(analysis?.hasAudio && analysis.soundRatio > 0.6 && !ctx.narration);
  const rate = spec.speed ?? 1;
  const len = Math.min(total, FRAGMENT_SECONDS[ctx.style] + (keepAudio ? 1.6 : 0));
  let ranges: Array<{ start: number; end: number }>;
  if (spec.start !== undefined || spec.end !== undefined) {
    const start = Math.min(Math.max(0, spec.start ?? 0), Math.max(0, total - 0.5));
    const end = Math.min(total, spec.end ?? start + len);
    ranges = [{ start, end: Math.max(end, start + 0.5) }];
  } else {
    const wanted = spec.fragments ?? (ctx.onlyClips && ctx.clipCount <= 2 && total >= 12 ? 2 : 1);
    const segs = analysis?.segments.length ? analysis.segments : [{ start: 0, end: total, score: 0 }];
    ranges = segs.slice(0, wanted).map((g) => ({ start: g.start, end: Math.min(total, g.start + len) }));
    // Not enough distinct good fragments: spread the remaining ones evenly through the clip.
    for (let k = ranges.length; k < wanted; k++) {
      const start = Math.max(0, ((k + 0.5) / wanted) * total - len / 2);
      ranges.push({ start, end: Math.min(total, start + len) });
    }
    ranges.sort((x, y) => x.start - y.start);
  }
  const framing = spec.framing && spec.framing !== 'auto' ? spec.framing : autoFraming(aspect, ctx.style);
  return ranges.map((r, k) => {
    const caption = k === 0 ? (spec.caption ?? ctx.takeCaption()) : undefined;
    return {
      id: `clip-${index + 1}${ranges.length > 1 ? `-${k + 1}` : ''}`,
      type: 'video-clip',
      duration: Math.max(1, Math.round(((r.end - r.start) / rate) * 100) / 100),
      props: {
        source: path,
        startFrom: Math.round(r.start * 100) / 100,
        playbackRate: rate,
        framing,
        focusX: analysis?.focusX ?? 0.5,
        focusY: analysis?.focusY ?? 0.5,
        ...(caption ? { caption, captionPosition: 'top' as const } : {}),
        muted: !keepAudio,
        volume: 1,
      },
    } satisfies SceneInput;
  });
}

/** Keeps a clip scene inside the available footage after the length was adjusted. */
function fitClipToFootage(sc: VideoConfig['scenes'][number], assets: Map<string, Asset>, files: Map<string, string>): VideoConfig['scenes'][number] {
  if (sc.type !== 'video-clip') return sc;
  const p = sc.props;
  const source = files.get(p.source);
  const asset = [...assets.values()].find((a) => a.file === source);
  const total = asset?.durationSeconds ?? null;
  if (!total) return sc;
  let rate = p.playbackRate;
  let need = sc.duration * rate;
  if (need > total) {
    rate = Math.max(0.5, Math.floor((total / sc.duration) * 100) / 100);
    need = sc.duration * rate;
  }
  const startFrom = Math.max(0, Math.min(p.startFrom, total - need));
  return { ...sc, props: { ...p, startFrom: Math.round(startFrom * 100) / 100, playbackRate: rate } };
}
