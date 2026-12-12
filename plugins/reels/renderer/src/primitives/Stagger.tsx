import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import type { AnimationPreset } from '../../../schemas/src/scenes.ts';
import { useReel } from '../lib/context.tsx';
import { entranceStyle, progress, staggerFrames } from '../lib/motion.ts';

/** Animates each child in sequence with the given entrance preset. */
export const Stagger: React.FC<{
  children: React.ReactNode;
  delay?: number;
  step?: number;
  preset?: AnimationPreset;
  style?: React.CSSProperties;
  itemStyle?: React.CSSProperties;
}> = ({ children, delay = 0, step, preset = 'slide-up', style, itemStyle }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { energy } = useReel();
  const s = step ?? staggerFrames(energy, fps);
  return (
    <div style={style}>
      {React.Children.toArray(children).map((child, i) => (
        <div key={i} style={{ ...itemStyle, ...entranceStyle(preset === 'stagger' ? 'slide-up' : preset, progress(frame, fps, energy, delay + i * s), 80) }}>
          {child}
        </div>
      ))}
    </div>
  );
};
