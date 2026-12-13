import React from 'react';
import { AbsoluteFill, interpolate, OffthreadVideo, useCurrentFrame, useVideoConfig } from 'remotion';
import { AutoFitText } from '../components/AutoFitText.tsx';
import { Background } from '../components/Background.tsx';
import { useAssetUrl, useReel, useSafeArea } from '../lib/context.tsx';
import { entranceStyle } from '../lib/motion.ts';
import { useAnim, type SceneProps } from './shared.tsx';

type Framing = 'cover' | 'blur' | 'brand' | 'fit' | 'pan' | 'pip';

interface Props {
  source: string;
  startFrom: number;
  playbackRate: number;
  framing: Framing;
  focusX: number;
  focusY: number;
  caption?: string;
  captionPosition: 'top' | 'bottom';
  muted: boolean;
  volume: number;
}

/**
 * The user's own footage, filling the vertical frame without distortion. Horizontal and square
 * shots are never stretched: they are cropped around the subject (cover/pan) or shown whole over a
 * blurred copy or the brand background (blur/brand/fit/pip).
 */
export const VideoClipScene: React.FC<SceneProps<Props>> = ({ id, props, durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const url = useAssetUrl();
  const { media, assets, brand } = useReel();
  const safe = useSafeArea();
  const { p } = useAnim();
  const src = url(props.source);
  if (!src) return null;
  const info = media[assets[props.source] ?? props.source];
  const aspect = info?.width && info.height ? info.width / info.height : 9 / 16;
  const trimBefore = Math.round(props.startFrom * fps);
  // Original sound fades in and out with the scene so cuts are not abrupt.
  const fade = Math.max(1, Math.round(fps * 0.25));
  const volume = (f: number) => props.volume * interpolate(f, [0, fade, durationInFrames - fade, durationInFrames], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const video = (style: React.CSSProperties, withSound: boolean) => (
    <OffthreadVideo src={src} trimBefore={trimBefore} playbackRate={props.playbackRate} muted={!withSound || props.muted} volume={withSound && !props.muted ? volume : 0} style={style} />
  );
  const zoom = interpolate(frame, [0, durationInFrames], [1.0, 1.06]);

  let body: React.ReactNode;
  if (props.framing === 'cover' || props.framing === 'pan') {
    // Crop to 9:16 around the focus point; "pan" glides across a wide shot.
    const pos = props.framing === 'pan' ? interpolate(frame, [0, durationInFrames], [Math.max(0, props.focusX - 0.25), Math.min(1, props.focusX + 0.25)]) : props.focusX;
    body = video({ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${pos * 100}% ${props.focusY * 100}%`, transform: `scale(${zoom})` }, true);
  } else {
    const backdrop =
      props.framing === 'blur' ? (
        <AbsoluteFill style={{ overflow: 'hidden' }}>
          {video({ width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(38px) brightness(0.55)', transform: 'scale(1.2)' }, false)}
        </AbsoluteFill>
      ) : props.framing === 'fit' ? (
        <AbsoluteFill style={{ background: '#000' }} />
      ) : (
        <Background spec={{ type: 'brand' }} seed={3} />
      );
    const maxW = props.framing === 'pip' ? width * 0.82 : width;
    const maxH = props.framing === 'pip' ? height * 0.5 : height * 0.72;
    let w = maxW;
    let h = w / aspect;
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    const rounded = props.framing === 'brand' || props.framing === 'pip';
    body = (
      <>
        {backdrop}
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div
            style={{
              width: w,
              height: h,
              overflow: 'hidden',
              borderRadius: rounded ? brand.cornerRadius : 0,
              boxShadow: rounded ? '0 40px 90px rgba(0,0,0,0.5)' : undefined,
              transform: `scale(${props.framing === 'blur' ? zoom : 1})`,
              ...entranceStyle(props.framing === 'pip' ? 'spring-pop' : 'none', p(0)),
            }}
          >
            {video({ width: '100%', height: '100%', objectFit: 'cover' }, true)}
          </div>
        </AbsoluteFill>
      </>
    );
  }

  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {body}
      {props.caption && (
        <div
          style={{
            position: 'absolute',
            left: safe.left,
            width: safe.width,
            top: props.captionPosition === 'top' ? safe.top : height - safe.bottom - 190,
            display: 'flex',
            justifyContent: 'center',
            ...entranceStyle(props.captionPosition === 'top' ? 'slide-down' : 'slide-up', p(4), 50),
          }}
        >
          <AutoFitText
            text={props.caption}
            probeKey={`${id}:caption`}
            width={safe.width}
            height={180}
            max={66}
            min={38}
            style={{ background: 'rgba(0,0,0,0.55)', borderRadius: 24, padding: '12px 22px', width: 'auto', maxWidth: safe.width }}
          />
        </div>
      )}
    </AbsoluteFill>
  );
};
