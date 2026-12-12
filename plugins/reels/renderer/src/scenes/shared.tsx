import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { useReel, useSafeArea } from '../lib/context.tsx';
import { progress } from '../lib/motion.ts';

export interface SceneProps<P = Record<string, unknown>> {
  id: string;
  index: number;
  props: P;
  durationInFrames: number;
}

/** Absolute box covering the safe area (text belongs inside it). */
export const SafeBox: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; justify?: 'center' | 'flex-start' | 'flex-end' | 'space-between' }> = ({ children, style, justify = 'center' }) => {
  const safe = useSafeArea();
  return (
    <div style={{ position: 'absolute', top: safe.top, left: safe.left, width: safe.width, height: safe.height, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: justify, ...style }}>
      {children}
    </div>
  );
};

export function useAnim() {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const { energy } = useReel();
  return { frame, fps, durationInFrames, energy, p: (delay = 0) => progress(frame, fps, energy, delay) };
}

/** Region for media: may extend beyond the text safe zone (visuals can sit under UI). */
export function useMediaRegion(withCaption: boolean): { top: number; left: number; width: number; height: number; captionTop: number; captionHeight: number } {
  const { width, height } = useReel();
  const safe = useSafeArea();
  const captionHeight = withCaption ? Math.round(height * 0.12) : 0;
  const top = withCaption ? safe.top + captionHeight + 10 : Math.round(height * 0.07);
  // Visuals may extend under the bottom UI area; text never does.
  const bottom = Math.round(height * 0.87);
  const left = Math.round(width * 0.05);
  return { top, left, width: width - 2 * left, height: bottom - top, captionTop: safe.top, captionHeight };
}

export function asText(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object' && 'text' in v) return String((v as { text: unknown }).text);
  return '';
}

export const Card: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; accent?: boolean }> = ({ children, style, accent }) => {
  const { brand } = useReel();
  return (
    <div
      style={{
        background: accent ? `linear-gradient(135deg, ${brand.colors.primary}, ${brand.colors.secondary})` : brand.colors.surface,
        border: accent ? 'none' : '2px solid rgba(255,255,255,0.12)',
        borderRadius: brand.cornerRadius,
        boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
        backdropFilter: 'blur(18px)',
        ...style,
      }}
    >
      {children}
    </div>
  );
};
