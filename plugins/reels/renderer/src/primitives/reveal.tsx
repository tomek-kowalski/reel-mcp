import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { useReel } from '../lib/context.tsx';
import { linear, progress } from '../lib/motion.ts';

type Base = { children: React.ReactNode; delay?: number; style?: React.CSSProperties };

/** Clip-path reveal in a direction. */
export const Reveal: React.FC<Base & { direction?: 'left' | 'right' | 'up' | 'down'; duration?: number }> = ({ children, delay = 0, direction = 'right', duration = 18, style }) => {
  const frame = useCurrentFrame();
  const p = linear(frame, delay, delay + duration);
  const r = (1 - p) * 100;
  const clip = direction === 'right' ? `inset(0 ${r}% 0 0)` : direction === 'left' ? `inset(0 0 0 ${r}%)` : direction === 'up' ? `inset(${r}% 0 0 0)` : `inset(0 0 ${r}% 0)`;
  return <div style={{ clipPath: clip, ...style }}>{children}</div>;
};

/** Soft gradient mask wipe; `shape="circle"` reveals from the center. */
export const Mask: React.FC<Base & { shape?: 'linear' | 'circle'; angle?: number }> = ({ children, delay = 0, shape = 'linear', angle = 180, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { energy } = useReel();
  const p = progress(frame, fps, energy, delay);
  const mask =
    shape === 'circle'
      ? `radial-gradient(circle at 50% 50%, #000 ${p * 75}%, transparent ${p * 75 + 8}%)`
      : `linear-gradient(${angle}deg, #000 ${p * 130 - 30}%, transparent ${p * 130}%)`;
  return <div style={{ WebkitMaskImage: mask, maskImage: mask, ...style }}>{children}</div>;
};
