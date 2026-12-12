import React, { createContext, useContext } from 'react';
import { staticFile } from 'remotion';
import type { ReelRenderProps } from '../../../schemas/src/render-props.ts';

const ReelContext = createContext<ReelRenderProps | null>(null);

export const ReelProvider: React.FC<{ value: ReelRenderProps; children: React.ReactNode }> = ({ value, children }) => (
  <ReelContext.Provider value={value}>{children}</ReelContext.Provider>
);

export function useReel(): ReelRenderProps {
  const ctx = useContext(ReelContext);
  if (!ctx) throw new Error('useReel() must be used inside <ReelProvider>');
  return ctx;
}

/** Resolves an asset reference or public path to a URL usable by <Img>/<OffthreadVideo>. */
export function useAssetUrl(): (ref: string | null | undefined) => string | null {
  const { assets } = useReel();
  return (ref) => {
    if (!ref) return null;
    const p = assets[ref] ?? ref;
    if (/^https:\/\//.test(p)) return p;
    return staticFile(p);
  };
}

export function publicUrl(path: string | null): string | null {
  if (!path) return null;
  return /^https:\/\//.test(path) ? path : staticFile(path);
}

/** Safe-area insets in pixels for the current composition. */
export function useSafeArea(): { top: number; bottom: number; left: number; right: number; width: number; height: number } {
  const { safeZone, width, height } = useReel();
  const top = Math.round(safeZone.top * height);
  const bottom = Math.round(safeZone.bottom * height);
  const left = Math.round(safeZone.left * width);
  const right = Math.round(safeZone.right * width);
  return { top, bottom, left, right, width: width - left - right, height: height - top - bottom };
}

export function fontStack(font: { family: string; fallback: string }): string {
  return font.family === 'system-ui' ? font.fallback : `"${font.family}", ${font.fallback}`;
}

export function useFonts(): { heading: string; body: string; headingWeight: number; bodyWeight: number } {
  const { brand, typography } = useReel();
  const heading = typography.headingFont ? `"${typography.headingFont}", ${brand.headingFont.fallback}` : fontStack(brand.headingFont);
  const body = typography.bodyFont ? `"${typography.bodyFont}", ${brand.bodyFont.fallback}` : fontStack(brand.bodyFont);
  return { heading, body, headingWeight: typography.headingWeight ?? brand.headingFont.weight, bodyWeight: brand.bodyFont.weight };
}
