import React from 'react';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { RecordingTimeline } from '../../../schemas/src/render-props.ts';
import { useReel } from '../lib/context.tsx';

/**
 * Overlays click ripples (and optionally a drawn cursor) on top of a recording, using the
 * timeline the recorder wrote while performing the real interactions. Coordinates are in the
 * recording's CSS viewport and are scaled to the box the video occupies.
 */
export const CursorHighlight: React.FC<{
  timeline: RecordingTimeline;
  /** Seconds skipped at the start of the recording. */
  startFrom?: number;
  playbackRate?: number;
  boxWidth: number;
  boxHeight: number;
  highlightClicks?: boolean;
  drawCursor?: boolean;
}> = ({ timeline, startFrom = 0, playbackRate = 1, boxWidth, boxHeight, highlightClicks = true, drawCursor = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { brand } = useReel();
  const t = startFrom + (frame / fps) * playbackRate;
  const sx = boxWidth / timeline.viewport.width;
  const sy = boxHeight / timeline.viewport.height;
  const pointerEvents = timeline.events.filter((e) => e.x !== undefined && e.y !== undefined);

  let cursor: { x: number; y: number } | null = null;
  if (drawCursor && pointerEvents.length > 0) {
    const nextIdx = pointerEvents.findIndex((e) => e.t > t);
    if (nextIdx === -1) cursor = { x: pointerEvents.at(-1)!.x!, y: pointerEvents.at(-1)!.y! };
    else if (nextIdx === 0) cursor = { x: pointerEvents[0]!.x!, y: pointerEvents[0]!.y! };
    else {
      const a = pointerEvents[nextIdx - 1]!;
      const b = pointerEvents[nextIdx]!;
      const k = (t - a.t) / Math.max(1e-6, b.t - a.t);
      cursor = { x: a.x! + (b.x! - a.x!) * k, y: a.y! + (b.y! - a.y!) * k };
    }
  }

  const ripples = highlightClicks ? timeline.events.filter((e) => e.type === 'click' && t >= e.t && t - e.t < 0.7) : [];
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
      {ripples.map((e, i) => {
        const age = (t - e.t) / 0.7;
        const size = interpolate(age, [0, 1], [30, 150]);
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: e.x! * sx - size / 2,
              top: e.y! * sy - size / 2,
              width: size,
              height: size,
              borderRadius: '50%',
              border: `6px solid ${brand.colors.accent}`,
              background: `${brand.colors.accent}33`,
              opacity: 1 - age,
            }}
          />
        );
      })}
      {cursor && (
        <svg width={44} height={44} viewBox="0 0 24 24" style={{ position: 'absolute', left: cursor.x * sx - 6, top: cursor.y * sy - 3, filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.45))' }}>
          <path d="M4 2l15 10.5-6.6 1.2 3.9 7.3-2.9 1.5-3.9-7.3L4 20z" fill="#fff" stroke="#111" strokeWidth={1.2} />
        </svg>
      )}
    </div>
  );
};
