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
  createdAt: string;
}
