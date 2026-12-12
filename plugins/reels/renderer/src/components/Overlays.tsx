import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { Position } from '../../../schemas/src/common.ts';
import type { Overlay } from '../../../schemas/src/scenes.ts';
import { useFonts, useReel, useSafeArea } from '../lib/context.tsx';
import { Logo } from './Logo.tsx';
import { MediaView } from './MediaView.tsx';

function placement(pos: Position, safe: ReturnType<typeof useSafeArea>, w: number, h: number, frameW: number, frameH: number): React.CSSProperties {
  const [v, hz] = pos.includes('-') ? (pos.split('-') as [string, string]) : pos === 'left' || pos === 'right' ? ['center', pos] : [pos, 'center'];
  const top = v === 'top' ? safe.top : v === 'bottom' ? frameH - safe.bottom - h : (frameH - h) / 2;
  const left = hz === 'left' ? safe.left : hz === 'right' ? frameW - safe.right - w : (frameW - w) / 2;
  return { position: 'absolute', top, left, width: w };
}

/** Scene overlays: badges, images, picture-in-picture, progress bar, logo bug. */
export const Overlays: React.FC<{ overlays: Overlay[]; sceneId: string }> = ({ overlays, sceneId }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const reel = useReel();
  const safe = useSafeArea();
  const fonts = useFonts();
  const { width, height, brand } = reel;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {overlays.map((o, i) => {
        if (o.type === 'progress') {
          const p = (frame + 1) / durationInFrames;
          return <div key={i} style={{ position: 'absolute', left: 0, bottom: 0, height: 10, width: `${p * 100}%`, background: o.color ?? brand.colors.accent }} />;
        }
        if (o.type === 'logo') {
          const w = Math.round(width * o.width);
          return (
            <div key={i} style={placement(o.position, safe, w, w / 3, width, height)}>
              <Logo width={w} />
            </div>
          );
        }
        const from = Math.round(o.from * fps);
        const to = o.to !== undefined ? Math.round(o.to * fps) : durationInFrames;
        if (frame < from || frame >= to) return null;
        const appear = interpolate(frame, [from, from + 10, to - 8, to], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
        if (o.type === 'text') {
          const text = o.text as unknown as string;
          const w = Math.round(safe.width * 0.9);
          const style: React.CSSProperties =
            o.style === 'badge'
              ? { background: brand.colors.primary, color: brand.colors.text, padding: '14px 28px', borderRadius: 999, display: 'inline-block' }
              : o.style === 'outline'
                ? { border: `3px solid ${brand.colors.text}`, padding: '12px 24px', borderRadius: 999, display: 'inline-block', color: brand.colors.text }
                : { color: brand.colors.text, textShadow: '0 4px 18px rgba(0,0,0,0.6)' };
          return (
            <div key={i} style={{ ...placement(o.position, safe, w, 90, width, height), textAlign: 'center', opacity: appear, transform: `translateY(${(1 - appear) * 20}px)` }}>
              <span data-reels-text={`${sceneId}:overlay-${i}`} data-text={text} style={{ fontFamily: fonts.body, fontWeight: 700, fontSize: 40, ...style }}>
                {text}
              </span>
            </div>
          );
        }
        const w = Math.round(width * o.width);
        if (o.type === 'image') {
          return (
            <div key={i} style={{ ...placement(o.position, safe, w, w, width, height), opacity: appear }}>
              <MediaView source={o.source} fit="contain" />
            </div>
          );
        }
        // picture-in-picture
        const h = o.shape === 'circle' ? w : Math.round(w * 1.4);
        return (
          <div
            key={i}
            style={{
              ...placement(o.position, safe, w, h, width, height),
              height: h,
              opacity: appear,
              transform: `scale(${0.85 + 0.15 * appear})`,
              borderRadius: o.shape === 'circle' ? '50%' : brand.cornerRadius,
              overflow: 'hidden',
              border: `5px solid ${brand.colors.text}`,
              boxShadow: '0 20px 50px rgba(0,0,0,0.5)',
            }}
          >
            <MediaView source={o.source} fit="cover" />
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
