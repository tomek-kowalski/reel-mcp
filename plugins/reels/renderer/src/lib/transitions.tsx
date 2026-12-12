import React from 'react';
import { AbsoluteFill } from 'remotion';
import { linearTiming, springTiming, type TransitionPresentation, type TransitionPresentationComponentProps, type TransitionTiming } from '@remotion/transitions';
import { clockWipe } from '@remotion/transitions/clock-wipe';
import { fade } from '@remotion/transitions/fade';
import { flip } from '@remotion/transitions/flip';
import { slide } from '@remotion/transitions/slide';
import { wipe } from '@remotion/transitions/wipe';
import type { Transition } from '../../../schemas/src/scenes.ts';

type ZoomProps = Record<string, never>;

/** Zoom-through transition: outgoing scene scales up and fades, incoming scales from 0.85. */
const ZoomPresentation: React.FC<TransitionPresentationComponentProps<ZoomProps>> = ({ children, presentationDirection, presentationProgress }) => {
  const entering = presentationDirection === 'entering';
  const scale = entering ? 0.85 + 0.15 * presentationProgress : 1 + 0.25 * presentationProgress;
  const opacity = entering ? presentationProgress : 1 - presentationProgress;
  return <AbsoluteFill style={{ transform: `scale(${scale})`, opacity }}>{children}</AbsoluteFill>;
};

const zoom = (): TransitionPresentation<ZoomProps> => ({ component: ZoomPresentation, props: {} });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function presentationFor(t: Transition, width: number, height: number): TransitionPresentation<any> {
  switch (t.type) {
    case 'slide':
      return slide({ direction: t.direction });
    case 'wipe':
      return wipe({ direction: t.direction });
    case 'flip':
      return flip({ direction: t.direction });
    case 'clock-wipe':
      return clockWipe({ width, height });
    case 'zoom':
      return zoom();
    default:
      return fade();
  }
}

export function timingFor(t: Transition, fps: number, energy: 'calm' | 'balanced' | 'dynamic'): TransitionTiming {
  const frames = Math.round(t.duration * fps);
  if (t.type === 'slide' || t.type === 'flip') {
    return springTiming({ durationInFrames: frames, durationRestThreshold: 0.001, config: { damping: energy === 'dynamic' ? 16 : 200 } });
  }
  return linearTiming({ durationInFrames: frames });
}
