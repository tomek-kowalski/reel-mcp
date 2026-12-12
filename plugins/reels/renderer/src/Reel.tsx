import React from 'react';
import { AbsoluteFill, useVideoConfig } from 'remotion';
import { TransitionSeries } from '@remotion/transitions';
import type { ReelRenderProps } from '../../schemas/src/render-props.ts';
import { AudioTracks } from './components/AudioTracks.tsx';
import { Background, Vignette } from './components/Background.tsx';
import { Captions } from './components/Captions.tsx';
import { useBrandFonts } from './components/FontLoader.tsx';
import { LayoutProbe } from './components/LayoutProbe.tsx';
import { Overlays } from './components/Overlays.tsx';
import { ReelProvider } from './lib/context.tsx';
import { exitStyle } from './lib/motion.ts';
import { presentationFor, timingFor } from './lib/transitions.tsx';
import { FULL_BLEED, SCENE_COMPONENTS } from './scenes/registry.ts';
import { useAnim } from './scenes/shared.tsx';

const SceneBody: React.FC<{ scene: ReelRenderProps['scenes'][number]; index: number; durationInFrames: number; exitFrames: number }> = ({ scene, index, durationInFrames, exitFrames }) => {
  const Component = SCENE_COMPONENTS[scene.type];
  const { frame } = useAnim();
  const full = FULL_BLEED.has(scene.type);
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      {!full && <Background spec={scene.background} seed={index} />}
      {!full && <Vignette strength={0.35} />}
      <AbsoluteFill style={exitStyle(frame, durationInFrames, exitFrames)}>
        <Component id={scene.id} index={index} props={scene.props} durationInFrames={durationInFrames} />
      </AbsoluteFill>
      <Overlays overlays={scene.overlays} sceneId={scene.id} />
    </AbsoluteFill>
  );
};

/** The main vertical video composition. Everything is derived from props and the frame. */
export const Reel: React.FC<ReelRenderProps> = (props) => {
  const { width, height } = useVideoConfig();
  const fontsReady = useBrandFonts([props.brand.headingFont, props.brand.bodyFont]);
  return (
    <ReelProvider value={props}>
      <AbsoluteFill style={{ background: props.brand.colors.background }}>
        {fontsReady && (
          <TransitionSeries>
            {props.scenes.flatMap((scene, i) => {
              const timing = props.timings[i]!;
              const t = props.transitions[i];
              // Scenes without an outgoing transition get a short exit so cuts do not feel abrupt.
              const exitFrames = t ? 0 : i < props.scenes.length - 1 ? Math.round(props.fps * 0.25) : 0;
              const items = [
                <TransitionSeries.Sequence key={scene.id} durationInFrames={timing.durationInFrames} name={scene.id}>
                  <LayoutProbe sceneId={scene.id} probeFrame={Math.round(timing.durationInFrames * 0.62)}>
                    <SceneBody scene={scene} index={i} durationInFrames={timing.durationInFrames} exitFrames={exitFrames} />
                  </LayoutProbe>
                </TransitionSeries.Sequence>,
              ];
              if (t) {
                items.push(<TransitionSeries.Transition key={`${scene.id}-t`} presentation={presentationFor(t, width, height)} timing={timingFor(t, props.fps, props.energy)} />);
              }
              return items;
            })}
          </TransitionSeries>
        )}
        <Captions />
        <AudioTracks audio={props.audio} durationInFrames={props.durationInFrames} />
      </AbsoluteFill>
    </ReelProvider>
  );
};
