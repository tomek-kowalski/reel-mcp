import React from 'react';
import { Composition, Still, type CalculateMetadataFunction } from 'remotion';
import type { ReelRenderProps } from '../../schemas/src/render-props.ts';
import { Cover } from './Cover.tsx';
import { DEFAULT_PROPS } from './default-props.ts';
import { Reel } from './Reel.tsx';

/** Size, fps and duration come from the project's render props, not from constants. */
const calculateMetadata: CalculateMetadataFunction<ReelRenderProps> = ({ props }) => ({
  width: props.width,
  height: props.height,
  fps: props.fps,
  durationInFrames: Math.max(1, props.durationInFrames),
});

export const Root: React.FC = () => (
  <>
    <Composition id="Reel" component={Reel} defaultProps={DEFAULT_PROPS} calculateMetadata={calculateMetadata} width={1080} height={1920} fps={30} durationInFrames={1} />
    <Still id="Cover" component={Cover} defaultProps={DEFAULT_PROPS} calculateMetadata={calculateMetadata} width={1080} height={1920} />
  </>
);
