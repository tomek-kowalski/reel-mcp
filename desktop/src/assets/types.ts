import type { VideoAnalysis } from './video-analysis.ts';

export interface VideoMeta {
  container: string;
  codec: string;
  audioCodec: string | null;
  fps: number;
  variableFrameRate: boolean;
  rotation: number;
  hdr: boolean;
  colorTransfer: string | null;
  /** Normalized copy made (otherwise the original file is used directly, never modified). */
  normalized: boolean;
  /** Analysis without per-frame samples. */
  analysis: Omit<VideoAnalysis, 'samples'>;
  /** Representative frames for Claude to look at (absolute JPEG paths with times). */
  keyframes: Array<{ t: number; file: string }>;
}

export type AssetKind = 'image' | 'video' | 'audio';

/** A media file prepared for rendering (converted, resized, probed). */
export interface Asset {
  id: string;
  kind: AssetKind;
  /** Original file name shown to the user. */
  name: string;
  /** Normalized file (absolute path) used for rendering. */
  file: string;
  /** Small JPEG thumbnail (absolute path), for the UI and for Claude to look at. */
  thumb: string | null;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  hasAlpha: boolean;
  /** Dominant colours (hex), used for automatic palettes. */
  palette: string[];
  source: 'user' | 'website' | 'recording' | 'builtin';
  /** Where it came from (file name or URL) — for provenance, never shown as a claim. */
  origin: string;
  /** Licence or origin note (required for music). */
  license?: string;
  video?: VideoMeta;
  createdAt: string;
}
