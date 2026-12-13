import React from 'react';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { useReel } from '../lib/context.tsx';
import { linear, progress, staggerFrames } from '../lib/motion.ts';

/** Reveals characters over time (grapheme-safe for Polish/German diacritics and emoji). */
export const Typewriter: React.FC<{ text: string; delay?: number; charsPerSecond?: number; caret?: boolean; style?: React.CSSProperties }> = ({
  text,
  delay = 0,
  charsPerSecond = 28,
  caret = true,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const graphemes = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment);
  const count = Math.max(0, Math.min(graphemes.length, Math.floor(((frame - delay) / fps) * charsPerSecond)));
  const done = count >= graphemes.length;
  const caretOn = caret && (!done || Math.floor(frame / (fps / 2)) % 2 === 0);
  return (
    <span style={style}>
      {/* The full text keeps its layout; the hidden part is transparent so lines never re-wrap. */}
      <span>{graphemes.slice(0, count).join('')}</span>
      <span style={{ opacity: caretOn ? 1 : 0, marginLeft: 2 }}>|</span>
      <span style={{ color: 'transparent' }}>{graphemes.slice(count).join('')}</span>
    </span>
  );
};

/** Marker-style highlight sweeping behind the words. */
export const Highlight: React.FC<{ children: React.ReactNode; delay?: number; color?: string; duration?: number }> = ({ children, delay = 0, color, duration = 14 }) => {
  const frame = useCurrentFrame();
  const { brand } = useReel();
  const p = linear(frame, delay, delay + duration);
  return (
    <span
      style={{
        backgroundImage: `linear-gradient(${color ?? brand.colors.accent}, ${color ?? brand.colors.accent})`,
        backgroundRepeat: 'no-repeat',
        backgroundSize: `${p * 100}% 38%`,
        backgroundPosition: '0 88%',
        padding: '0 0.08em',
        boxDecorationBreak: 'clone',
        WebkitBoxDecorationBreak: 'clone',
      }}
    >
      {children}
    </span>
  );
};

/** Renders text with `emphasis` words highlighted after the entrance. */
export const EmphasisText: React.FC<{ text: string; emphasis: string[]; delay?: number }> = ({ text, emphasis, delay = 0 }) => {
  if (emphasis.length === 0) return <>{text}</>;
  const escaped = emphasis.filter(Boolean).map((e) => e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const parts = text.split(new RegExp(`(${escaped.join('|')})`, 'giu'));
  return (
    <>
      {parts.map((part, i) =>
        emphasis.some((e) => e.toLowerCase() === part.toLowerCase()) ? (
          <Highlight key={i} delay={delay + 6 + i * 3}>
            {part}
          </Highlight>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        ),
      )}
    </>
  );
};

/** Word-by-word staggered entrance. */
export const StaggerWords: React.FC<{ text: string; delay?: number; style?: React.CSSProperties }> = ({ text, delay = 0, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { energy } = useReel();
  const step = Math.max(1, Math.round(staggerFrames(energy, fps) / 2));
  return (
    <span style={style}>
      {text.split(/(\s+)/).map((w, i) => {
        if (/^\s+$/.test(w)) return w;
        const p = progress(frame, fps, energy, delay + i * step);
        return (
          <span key={i} style={{ display: 'inline-block', opacity: Math.min(1, p * 1.4), transform: `translateY(${interpolate(p, [0, 1], [40, 0])}px)` }}>
            {w}
          </span>
        );
      })}
    </span>
  );
};
