import React from 'react';
import { AbsoluteFill, Img, interpolate, OffthreadVideo, useCurrentFrame, useVideoConfig } from 'remotion';
import type { Background as BackgroundSpec } from '../../../schemas/src/scenes.ts';
import { useAssetUrl, useReel } from '../lib/context.tsx';

/** Scene background: brand, solid, (animated) gradient, mesh, image (Ken Burns) or video. */
export const Background: React.FC<{ spec?: BackgroundSpec; seed?: number }> = ({ spec, seed = 0 }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const reel = useReel();
  const url = useAssetUrl();
  const { colors } = reel.brand;
  const s = spec ?? reel.background;

  if (s.type === 'brand') {
    const preset = reel.brand.backgrounds[seed % Math.max(1, reel.brand.backgrounds.length)];
    if (preset && preset.type !== 'brand') return <Background spec={preset} seed={seed} />;
    return <Background spec={{ type: 'mesh', colors: [colors.background, colors.primary, colors.secondary] }} seed={seed} />;
  }
  if (s.type === 'solid') return <AbsoluteFill style={{ background: s.color }} />;
  if (s.type === 'gradient') {
    const angle = s.angle + interpolate(frame, [0, durationInFrames], [0, s.animate]);
    return <AbsoluteFill style={{ background: `linear-gradient(${angle}deg, ${s.colors.join(', ')})` }} />;
  }
  if (s.type === 'mesh') {
    // Slowly drifting radial blobs; positions are a pure function of the frame and seed.
    const [base, ...rest] = s.colors;
    const blobs = rest.map((c, i) => {
      const phase = (frame / 240 + i * 1.7 + seed * 0.9) * Math.PI;
      const x = 30 + 40 * Math.sin(phase + i);
      const y = 25 + 50 * Math.cos(phase * 0.8 + i * 2);
      return `radial-gradient(circle at ${x}% ${y}%, ${c}cc 0%, ${c}00 55%)`;
    });
    return <AbsoluteFill style={{ background: [...blobs, base].join(', ') }} />;
  }
  if (s.type === 'image') {
    const src = url(s.source);
    const scale = s.kenBurns ? interpolate(frame, [0, durationInFrames], [1.05, 1.18]) : 1;
    return (
      <AbsoluteFill style={{ background: colors.background, overflow: 'hidden' }}>
        {src && <Img src={src} style={{ width: '100%', height: '100%', objectFit: s.fit, transform: `scale(${scale})`, filter: s.blur ? `blur(${s.blur}px)` : undefined }} />}
        {s.dim > 0 && <AbsoluteFill style={{ background: `rgba(0,0,0,${s.dim})` }} />}
      </AbsoluteFill>
    );
  }
  if (s.type === 'video') {
    const src = url(s.source);
    return (
      <AbsoluteFill style={{ background: colors.background, overflow: 'hidden' }}>
        {src && (
          <OffthreadVideo
            src={src}
            muted={s.muted}
            trimBefore={Math.round(s.startFrom * reel.fps)}
            style={{ width: '100%', height: '100%', objectFit: 'cover', filter: s.blur ? `blur(${s.blur}px)` : undefined }}
          />
        )}
        {s.dim > 0 && <AbsoluteFill style={{ background: `rgba(0,0,0,${s.dim})` }} />}
      </AbsoluteFill>
    );
  }
  return null;
};

/** Subtle film grain/vignette to avoid flat "slideshow" looks. */
export const Vignette: React.FC<{ strength?: number }> = ({ strength = 0.45 }) => (
  <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 45%, transparent 55%, rgba(0,0,0,${strength}) 100%)`, pointerEvents: 'none' }} />
);
