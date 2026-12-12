import React, { useLayoutEffect, useRef } from 'react';
import { useCurrentFrame } from 'remotion';
import { useReel } from '../lib/context.tsx';

export const LAYOUT_LOG_PREFIX = '[reels:layout]';

/**
 * Wraps a scene. When layout probing is enabled, logs the bounding boxes of all text marked
 * with data-reels-text at `probeFrame`, so validation can check overflow and safe zones on the
 * real browser layout. The render orchestrator collects these logs via onBrowserLog.
 */
export const LayoutProbe: React.FC<{ sceneId: string; probeFrame: number; children: React.ReactNode }> = ({ sceneId, probeFrame, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useCurrentFrame();
  const { layoutProbe, language, width, height } = useReel();
  useLayoutEffect(() => {
    if (!layoutProbe || frame !== probeFrame || !ref.current) return;
    const root = ref.current.getBoundingClientRect();
    // Scale between CSS layout and screen (Studio zoom); 1 when rendering.
    const k = root.width > 0 ? width / root.width : 1;
    const items = [...ref.current.querySelectorAll<HTMLElement>('[data-reels-text]')].map((el) => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const fontSize = parseFloat(style.fontSize);
      // Glyph ascenders/descenders overhang tight line boxes by a few px without clipping anything;
      // real overflow is content beyond the box by a sizeable part of a line.
      const tol = Math.max(3, fontSize * 0.3);
      return {
        key: el.dataset.reelsText,
        text: (el.dataset.text ?? el.textContent ?? '').slice(0, 200),
        x: Math.round((r.left - root.left) * k),
        y: Math.round((r.top - root.top) * k),
        w: Math.round(r.width * k),
        h: Math.round(r.height * k),
        fontSize,
        overflow: el.dataset.overflow === 'true' || el.scrollWidth > el.clientWidth + tol || el.scrollHeight > el.clientHeight + tol,
        fit: el.dataset.overflow ?? null,
        scroll: [el.scrollWidth, el.clientWidth, el.scrollHeight, el.clientHeight],
        visible: style.visibility !== 'hidden' && Number(style.opacity) > 0.05,
      };
    });
    console.log(LAYOUT_LOG_PREFIX + JSON.stringify({ scene: sceneId, frame, language, width, height, items }));
  });
  return (
    <div ref={ref} style={{ position: 'absolute', inset: 0 }}>
      {children}
    </div>
  );
};
