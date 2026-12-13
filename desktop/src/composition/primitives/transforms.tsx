import React from 'react';
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { useReel } from '../lib/context.tsx';
import { linear, springConfig } from '../lib/motion.ts';

type Base = { children: React.ReactNode; delay?: number; style?: React.CSSProperties };

/** Fades children in over `duration` frames (frame-based, deterministic). */
export const Fade: React.FC<Base & { duration?: number; out?: number }> = ({ children, delay = 0, duration = 15, out, style }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  let opacity = linear(frame, delay, delay + duration);
  if (out) opacity *= 1 - linear(frame, durationInFrames - out, durationInFrames);
  return <div style={{ opacity, ...style }}>{children}</div>;
};

export const Slide: React.FC<Base & { from?: 'up' | 'down' | 'left' | 'right'; distance?: number }> = ({ children, delay = 0, from = 'up', distance = 140, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { energy } = useReel();
  const p = spring({ frame: frame - delay, fps, config: springConfig(energy) });
  const d = (1 - p) * distance;
  const t = from === 'up' ? `translateY(${d}px)` : from === 'down' ? `translateY(${-d}px)` : from === 'left' ? `translateX(${d}px)` : `translateX(${-d}px)`;
  return <div style={{ transform: t, opacity: Math.min(1, p * 1.5), ...style }}>{children}</div>;
};

export const Scale: React.FC<Base & { from?: number; to?: number }> = ({ children, delay = 0, from = 0.6, to = 1, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { energy } = useReel();
  const p = spring({ frame: frame - delay, fps, config: springConfig(energy) });
  return <div style={{ transform: `scale(${from + (to - from) * p})`, opacity: Math.min(1, p * 1.5), ...style }}>{children}</div>;
};

/** Slow continuous zoom across the whole sequence (Ken Burns style). */
export const Zoom: React.FC<Base & { from?: number; to?: number; origin?: string }> = ({ children, from = 1, to = 1.15, origin = '50% 50%', style }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const s = interpolate(frame, [0, durationInFrames], [from, to], { extrapolateRight: 'clamp', easing: Easing.inOut(Easing.quad) });
  return <div style={{ width: '100%', height: '100%', transform: `scale(${s})`, transformOrigin: origin, ...style }}>{children}</div>;
};

export const Pan: React.FC<Base & { x?: [number, number]; y?: [number, number] }> = ({ children, x = [0, 0], y = [0, -80], style }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const tx = interpolate(frame, [0, durationInFrames], x, { extrapolateRight: 'clamp' });
  const ty = interpolate(frame, [0, durationInFrames], y, { extrapolateRight: 'clamp' });
  return <div style={{ width: '100%', height: '100%', transform: `translate(${tx}px, ${ty}px)`, ...style }}>{children}</div>;
};

/** Layers move at different speeds; depth 0 = static, 1 = full `travel`. */
export const Parallax: React.FC<Base & { depth: number; travel?: number; axis?: 'x' | 'y' }> = ({ children, depth, travel = 160, axis = 'y', style }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const v = interpolate(frame, [0, durationInFrames], [travel * depth * 0.5, -travel * depth * 0.5]);
  return <div style={{ position: 'absolute', inset: 0, transform: axis === 'y' ? `translateY(${v}px)` : `translateX(${v}px)`, ...style }}>{children}</div>;
};

/** Spring-based movement between two points. */
export const SpringMove: React.FC<Base & { fromXY: [number, number]; toXY?: [number, number] }> = ({ children, delay = 0, fromXY, toXY = [0, 0], style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { energy } = useReel();
  const p = spring({ frame: frame - delay, fps, config: springConfig(energy) });
  const x = fromXY[0] + (toXY[0] - fromXY[0]) * p;
  const y = fromXY[1] + (toXY[1] - fromXY[1]) * p;
  return <div style={{ transform: `translate(${x}px, ${y}px)`, ...style }}>{children}</div>;
};

/** Gentle floating motion (idle animation for mockups and cards). */
export const Float: React.FC<Base & { amplitude?: number; period?: number }> = ({ children, amplitude = 10, period = 90, style }) => {
  const frame = useCurrentFrame();
  const y = Math.sin((frame / period) * Math.PI * 2) * amplitude;
  return <div style={{ transform: `translateY(${y}px)`, ...style }}>{children}</div>;
};
