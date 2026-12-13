import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { useReel } from '../lib/context.tsx';
import { springConfig } from '../lib/motion.ts';

export type MockupKind = 'none' | 'phone' | 'tablet' | 'browser' | 'laptop';

/** Size of the content area for a mockup that must fit `maxW`×`maxH`, given the media aspect. */
export function mockupContentSize(kind: MockupKind, maxW: number, maxH: number, mediaAspect: number): { width: number; height: number; outerW: number; outerH: number } {
  const chrome = kind === 'phone' ? { x: 36, y: 36 } : kind === 'tablet' ? { x: 40, y: 40 } : kind === 'browser' ? { x: 0, y: 64 } : kind === 'laptop' ? { x: 32, y: 96 } : { x: 0, y: 0 };
  let width = maxW - chrome.x;
  let height = width / mediaAspect;
  if (height + chrome.y > maxH) {
    height = maxH - chrome.y;
    width = height * mediaAspect;
  }
  return { width: Math.round(width), height: Math.round(height), outerW: Math.round(width + chrome.x), outerH: Math.round(height + chrome.y) };
}

/**
 * Device or browser frame with an animated entrance (spring rise + optional 3D tilt that
 * settles). Children fill the screen area.
 */
export const Mockup: React.FC<{
  kind: MockupKind;
  width: number;
  height: number;
  url?: string;
  tilt?: boolean;
  delay?: number;
  children: React.ReactNode;
}> = ({ kind, width, height, url, tilt = false, delay = 0, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { brand, energy } = useReel();
  const p = spring({ frame: frame - delay, fps, config: springConfig(energy) });
  const rotY = tilt ? (1 - p) * 28 - 8 * p + Math.sin(frame / 50) * 2 : 0;
  const rotX = tilt ? (1 - p) * 10 + 4 * p : 0;
  const transform = `perspective(2400px) translateY(${(1 - p) * 220}px) rotateY(${rotY}deg) rotateX(${rotX}deg) scale(${0.92 + 0.08 * p})`;
  const shadow = '0 50px 120px rgba(0,0,0,0.55), 0 10px 30px rgba(0,0,0,0.35)';
  const screen = <div style={{ width, height, overflow: 'hidden', position: 'relative', background: '#000' }}>{children}</div>;

  if (kind === 'none') {
    return <div style={{ transform, opacity: Math.min(1, p * 1.5), borderRadius: brand.cornerRadius, overflow: 'hidden', boxShadow: shadow }}>{screen}</div>;
  }
  if (kind === 'phone' || kind === 'tablet') {
    const bezel = kind === 'phone' ? 18 : 20;
    const radius = kind === 'phone' ? 64 : 40;
    return (
      <div style={{ transform, opacity: Math.min(1, p * 1.5), padding: bezel, borderRadius: radius, background: 'linear-gradient(145deg,#2b2d33,#0d0e10)', boxShadow: `${shadow}, inset 0 0 0 2px #45474d` }}>
        <div style={{ borderRadius: radius - bezel, overflow: 'hidden', position: 'relative' }}>
          {screen}
          {kind === 'phone' && <div style={{ position: 'absolute', top: 14, left: '50%', width: 120, height: 34, marginLeft: -60, borderRadius: 20, background: '#000' }} />}
        </div>
      </div>
    );
  }
  if (kind === 'browser') {
    return (
      <div style={{ transform, opacity: Math.min(1, p * 1.5), borderRadius: 22, overflow: 'hidden', boxShadow: shadow, background: '#1f2227' }}>
        <div style={{ height: 64, display: 'flex', alignItems: 'center', gap: 12, padding: '0 22px', background: '#2a2d33' }}>
          {['#ff5f57', '#febc2e', '#28c840'].map((c) => (
            <div key={c} style={{ width: 16, height: 16, borderRadius: 8, background: c }} />
          ))}
          <div style={{ flex: 1, marginLeft: 12, height: 36, borderRadius: 18, background: '#16181c', color: '#c9cdd4', fontSize: 22, display: 'flex', alignItems: 'center', padding: '0 18px', fontFamily: 'Inter, "Segoe UI", Arial, sans-serif', overflow: 'hidden', whiteSpace: 'nowrap' }}>
            {url ?? brand.website?.replace(/^https?:\/\//, '') ?? ''}
          </div>
        </div>
        {screen}
      </div>
    );
  }
  // laptop
  return (
    <div style={{ transform, opacity: Math.min(1, p * 1.5), display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ padding: 16, paddingBottom: 24, borderRadius: '24px 24px 0 0', background: '#16171a', boxShadow: shadow }}>{screen}</div>
      <div style={{ width: width + 120, height: 28, borderRadius: '0 0 28px 28px', background: 'linear-gradient(#c9ccd1,#8d9096)' }} />
    </div>
  );
};
