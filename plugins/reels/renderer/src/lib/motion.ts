import type React from 'react';
import { Easing, interpolate, spring, type SpringConfig } from 'remotion';
import type { AnimationPreset } from '../../../schemas/src/scenes.ts';

export type Energy = 'calm' | 'balanced' | 'dynamic';

/** Spring presets per animation energy. All motion is a pure function of the frame. */
export function springConfig(energy: Energy): Partial<SpringConfig> {
  switch (energy) {
    case 'calm':
      return { damping: 200, stiffness: 80, mass: 1 };
    case 'dynamic':
      return { damping: 14, stiffness: 180, mass: 0.7 };
    default:
      return { damping: 20, stiffness: 120, mass: 0.9 };
  }
}

export function staggerFrames(energy: Energy, fps: number): number {
  return Math.round(fps * (energy === 'dynamic' ? 0.08 : energy === 'calm' ? 0.2 : 0.12));
}

export function progress(frame: number, fps: number, energy: Energy, delay = 0, durationInFrames?: number): number {
  return spring({ frame: frame - delay, fps, config: springConfig(energy), durationInFrames });
}

export function linear(frame: number, from: number, to: number, out: [number, number] = [0, 1], easing: (t: number) => number = Easing.bezier(0.22, 1, 0.36, 1)): number {
  return interpolate(frame, [from, to], out, { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing });
}

/**
 * Style for an entrance preset at progress p (0..1). Text-specific presets (typewriter,
 * highlight) are handled by their components and fall back to a fade here.
 */
export function entranceStyle(preset: AnimationPreset, p: number, distance = 120): React.CSSProperties {
  const o = Math.min(1, Math.max(0, p * 1.4));
  switch (preset) {
    case 'none':
      return {};
    case 'fade':
    case 'typewriter':
    case 'highlight':
    case 'stagger':
      return { opacity: o };
    case 'slide-up':
      return { opacity: o, transform: `translateY(${(1 - p) * distance}px)` };
    case 'slide-down':
      return { opacity: o, transform: `translateY(${-(1 - p) * distance}px)` };
    case 'slide-left':
      return { opacity: o, transform: `translateX(${(1 - p) * distance}px)` };
    case 'slide-right':
      return { opacity: o, transform: `translateX(${-(1 - p) * distance}px)` };
    case 'scale':
      return { opacity: o, transform: `scale(${0.7 + 0.3 * p})` };
    case 'zoom':
      return { opacity: o, transform: `scale(${1.6 - 0.6 * p})` };
    case 'spring-pop':
      return { opacity: o, transform: `scale(${p})` };
    case 'reveal':
      return { clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` };
    case 'mask':
      return {
        WebkitMaskImage: `linear-gradient(180deg, #000 ${p * 120 - 20}%, transparent ${p * 120}%)`,
        maskImage: `linear-gradient(180deg, #000 ${p * 120 - 20}%, transparent ${p * 120}%)`,
      };
    case 'blur-in':
      return { opacity: o, filter: `blur(${(1 - p) * 24}px)` };
    default:
      return { opacity: o };
  }
}

/** Exit: fades and lifts content during the last frames of a scene. */
export function exitStyle(frame: number, durationInFrames: number, exitFrames: number): React.CSSProperties {
  if (exitFrames <= 0) return {};
  const p = linear(frame, durationInFrames - exitFrames, durationInFrames, [0, 1], Easing.in(Easing.cubic));
  if (p <= 0) return {};
  return { opacity: 1 - p, transform: `translateY(${-p * 40}px)` };
}
