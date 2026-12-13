import React from 'react';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { useReel } from '../lib/context.tsx';

/** Counts from 0 to `value` with locale-aware number formatting. */
export const AnimatedCounter: React.FC<{
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  delay?: number;
  durationSeconds?: number;
  style?: React.CSSProperties;
}> = ({ value, decimals = 0, prefix = '', suffix = '', delay = 0, durationSeconds = 1.4, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { language } = useReel();
  const v = interpolate(frame, [delay, delay + durationSeconds * fps], [0, value], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
  const text = new Intl.NumberFormat(language, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(v);
  return (
    <span style={{ fontVariantNumeric: 'tabular-nums', ...style }}>
      {prefix}
      {text}
      {suffix}
    </span>
  );
};
