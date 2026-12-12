import type { SafeZone } from '../../schemas/src/index.ts';
import { Report } from './report.ts';

export const LAYOUT_PREFIX = '[reels:layout]';

export interface LayoutItem {
  key: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize: number;
  overflow: boolean;
  visible: boolean;
}

export interface LayoutSample {
  scene: string;
  frame: number;
  language: string;
  width: number;
  height: number;
  items: LayoutItem[];
}

/** Parses "[reels:layout]{...}" browser log lines. */
export function parseLayoutLogs(lines: string[]): LayoutSample[] {
  const out: LayoutSample[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const idx = line.indexOf(LAYOUT_PREFIX);
    if (idx === -1) continue;
    try {
      const sample = JSON.parse(line.slice(idx + LAYOUT_PREFIX.length)) as LayoutSample;
      const key = `${sample.language}:${sample.scene}:${sample.frame}`;
      if (seen.has(key)) continue; // multiple browser tabs may log the same frame
      seen.add(key);
      out.push(sample);
    } catch {
      // ignore malformed lines
    }
  }
  return out;
}

/**
 * Checks real browser layout: overflowing text, text outside the safe zone, text below the
 * minimum readable size, captions too low.
 */
export function checkLayout(samples: LayoutSample[], safe: SafeZone, opts: { minFontSizePx: number; captionsMaxBottom: number; coverCropAspect?: number }, report: Report = new Report()): Report {
  for (const s of samples) {
    const top = s.height * safe.top;
    const bottom = s.height * (1 - safe.bottom);
    const left = s.width * safe.left;
    const right = s.width * (1 - safe.right);
    const tol = 4;
    for (const it of s.items) {
      if (!it.visible || it.w === 0 || it.h === 0) continue;
      const where = `${s.language}/${s.scene}`;
      const label = JSON.stringify(it.text.slice(0, 60));
      if (it.overflow) report.error('layout.overflow', `[${where}] Text ${label} does not fit its box`, it.key, { item: it });
      const isCaption = it.key === 'captions';
      if (s.scene === 'cover') {
        // Profile grid crop: centered region with the given aspect.
        const aspect = opts.coverCropAspect ?? 0.75;
        const cropH = s.width / aspect;
        const cropTop = (s.height - cropH) / 2;
        if (it.y < cropTop - tol || it.y + it.h > cropTop + cropH + tol) report.warn('cover.outside-crop', `[cover] Text ${label} is outside the profile-grid crop`, it.key);
        continue;
      }
      if (it.y < top - tol || it.y + it.h > bottom + tol || it.x < left - tol || it.x + it.w > right + tol) {
        report.warn('layout.safe-zone', `[${where}] Text ${label} extends outside the safe zone (y ${it.y}-${it.y + it.h}, allowed ${Math.round(top)}-${Math.round(bottom)})`, it.key, { item: it });
      }
      if (isCaption && it.y + it.h > s.height * opts.captionsMaxBottom + tol) {
        report.warn('captions.position', `[${where}] Caption ${label} sits too low (bottom ${it.y + it.h}px)`, it.key);
      }
      if (it.fontSize < opts.minFontSizePx) {
        report.warn('layout.small-text', `[${where}] Text ${label} uses ${it.fontSize}px; under ${opts.minFontSizePx}px is hard to read on phones`, it.key);
      }
    }
  }
  return report;
}
