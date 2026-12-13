import type { Background, Overlay, Scene, Transition } from './scenes.ts';
import type { SafeZone } from './platform.ts';
import type { CaptionCue, VideoConfig } from './video-config.ts';

/** Recursively replaces localized text records with plain strings. */
export type Resolved<T> = T extends string
  ? string
  : T extends Array<infer U>
    ? Array<Resolved<U>>
    : T extends Record<string, unknown>
      ? { [K in keyof T]: Resolved<T[K]> }
      : T;

export type ResolvedScene = Scene & { props: Record<string, unknown> };

export interface MediaInfo {
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  hasAudio: boolean;
  hasVideo: boolean;
}

export interface ResolvedFont {
  family: string;
  /** Path relative to the bundle's public dir, or https URL; null for system fonts. */
  src: string | null;
  weight: number;
  fallback: string;
}

export interface ResolvedBrand {
  id: string;
  companyName: string;
  website: string | null;
  colors: {
    primary: string;
    secondary: string;
    accent: string;
    background: string;
    surface: string;
    text: string;
    mutedText: string;
  };
  logos: { primary: string | null; light: string | null; dark: string | null; icon: string | null };
  headingFont: ResolvedFont;
  bodyFont: ResolvedFont;
  uppercaseHeadings: boolean;
  letterSpacing: number;
  cornerRadius: number;
  energy: 'calm' | 'balanced' | 'dynamic';
  defaultTransition: Transition['type'];
  backgrounds: Background[];
  handles: Array<{ network: string; handle: string }>;
}

export interface TimelineEvent {
  /** Seconds from the start of the trimmed recording. */
  t: number;
  type: 'move' | 'click' | 'down' | 'up' | 'scroll' | 'key' | 'fill' | 'marker';
  x?: number;
  y?: number;
  label?: string;
}

/** Written by the recorder next to each recording (recordings/<id>.timeline.json). */
export interface RecordingTimeline {
  recordingId: string;
  viewport: { width: number; height: number };
  deviceScaleFactor: number;
  durationSeconds: number;
  events: TimelineEvent[];
}

export interface SceneTiming {
  id: string;
  index: number;
  /** First frame of the scene in the composition. */
  from: number;
  durationInFrames: number;
  /** Frames this scene overlaps with the next one (transition). */
  transitionOutFrames: number;
}

export interface ResolvedAudio {
  music: null | {
    src: string;
    volume: number;
    startFromFrames: number;
    fadeInFrames: number;
    fadeOutFrames: number;
    loop: boolean;
    duckingVolume: number | null;
    duckingRampFrames: number;
    gain: number;
  };
  voiceover: Array<{ src: string; fromFrame: number; durationInFrames: number | null; volume: number }>;
  /** Frames where original clip sound plays; music is ducked there. */
  duck: Array<{ fromFrame: number; toFrame: number }>;
}

/** Everything a composition needs; produced by core/src/render-props.ts per language variant. */
export interface ReelRenderProps {
  [key: string]: unknown;
  projectId: string;
  language: string;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  scenes: ResolvedScene[];
  timings: SceneTiming[];
  transitions: Array<Transition | null>;
  background: Background;
  brand: ResolvedBrand;
  typography: VideoConfig['typography'];
  energy: 'calm' | 'balanced' | 'dynamic';
  safeZone: SafeZone;
  captions: { enabled: boolean; burnIn: boolean; style: VideoConfig['captions']['style']; cues: CaptionCue[] };
  audio: ResolvedAudio;
  /** Asset reference → path in the public dir (or https URL). */
  assets: Record<string, string>;
  media: Record<string, MediaInfo>;
  /** Recording timelines referenced by scenes (inlined for deterministic rendering). */
  timelines: Record<string, RecordingTimeline>;
  globalOverlays: Overlay[];
  /** When true, scenes log layout measurements ("[reels:layout]") for validation. */
  layoutProbe: boolean;
  /** Render a single scene only (preview); null renders all. */
  onlyScene: string | null;
  cover: null | { title: string | null; background: Background | null };
}
