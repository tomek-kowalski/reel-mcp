import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { useFonts, useReel, useSafeArea } from '../lib/context.tsx';
import { LayoutProbe } from './LayoutProbe.tsx';

/** Burned-in captions, kept inside the safe zone. */
export const Captions: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { captions, width, height, language } = useReel();
  const safe = useSafeArea();
  const fonts = useFonts();
  if (!captions.enabled || !captions.burnIn || captions.cues.length === 0) return null;
  const t = frame / fps;
  const cueIndex = captions.cues.findIndex((c) => t >= c.start && t < c.end);
  const cue = captions.cues[cueIndex];
  if (!cue) return null;
  const probeFrame = Math.round(((cue.start + cue.end) / 2) * fps);
  const s = captions.style;
  const appear = interpolate(t - cue.start, [0, 0.12], [0, 1], { extrapolateRight: 'clamp' });
  // Keep the caption block inside the safe zone regardless of the configured position.
  const center = Math.min(Math.max(s.position * height, safe.top + s.fontSize), height - safe.bottom - s.fontSize * 1.6);
  return (
    <LayoutProbe sceneId={`captions-${cueIndex}`} probeFrame={probeFrame}>
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div
        style={{
          position: 'absolute',
          left: (width - width * s.maxWidth) / 2,
          width: width * s.maxWidth,
          top: center,
          transform: `translateY(-50%) scale(${0.96 + 0.04 * appear})`,
          opacity: appear,
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        <div
          lang={language}
          data-reels-text="captions"
          data-text={cue.text}
          style={{
            fontFamily: fonts.body,
            fontWeight: s.fontWeight,
            fontSize: s.fontSize,
            lineHeight: 1.25,
            color: s.color,
            background: s.background,
            padding: '14px 26px',
            borderRadius: 18,
            textAlign: 'center',
            textTransform: s.uppercase ? 'uppercase' : undefined,
            whiteSpace: 'pre-line',
            boxDecorationBreak: 'clone',
          }}
        >
          {cue.text}
        </div>
      </div>
    </AbsoluteFill>
    </LayoutProbe>
  );
};
