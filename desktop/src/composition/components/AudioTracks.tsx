import React from 'react';
import { Audio, interpolate, Sequence } from 'remotion';
import type { ResolvedAudio } from '../../schemas/render-props.ts';
import { publicUrl } from '../lib/context.tsx';

/** Music volume at a frame: fade in/out, ducked while narration plays. */
export function musicVolumeAt(frame: number, total: number, audio: ResolvedAudio): number {
  const m = audio.music;
  if (!m) return 0;
  const fadeIn = m.fadeInFrames > 0 ? interpolate(frame, [0, m.fadeInFrames], [0, 1], { extrapolateRight: 'clamp' }) : 1;
  const fadeOut = m.fadeOutFrames > 0 ? interpolate(frame, [total - m.fadeOutFrames, total], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 1;
  let duck = 1;
  if (m.duckingVolume !== null) {
    const ramp = Math.max(1, m.duckingRampFrames);
    const ranges = [...audio.voiceover.map((vo) => ({ fromFrame: vo.fromFrame, toFrame: vo.fromFrame + (vo.durationInFrames ?? total - vo.fromFrame) })), ...(audio.duck ?? [])];
    for (const vo of ranges) {
      const end = vo.toFrame;
      const level = interpolate(frame, [vo.fromFrame - ramp, vo.fromFrame, end, end + ramp], [1, m.duckingVolume / m.volume, m.duckingVolume / m.volume, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
      duck = Math.min(duck, level);
    }
  }
  return Math.max(0, m.volume * m.gain * fadeIn * fadeOut * duck);
}

export const AudioTracks: React.FC<{ audio: ResolvedAudio; durationInFrames: number }> = ({ audio, durationInFrames }) => {
  const music = audio.music;
  return (
    <>
      {music && (
        <Audio
          src={publicUrl(music.src)!}
          trimBefore={music.startFromFrames}
          loop={music.loop}
          volume={(f) => musicVolumeAt(f, durationInFrames, audio)}
        />
      )}
      {audio.voiceover.map((vo, i) => (
        <Sequence key={i} from={vo.fromFrame} durationInFrames={vo.durationInFrames ?? durationInFrames - vo.fromFrame} layout="none">
          <Audio src={publicUrl(vo.src)!} volume={vo.volume} />
        </Sequence>
      ))}
    </>
  );
};
