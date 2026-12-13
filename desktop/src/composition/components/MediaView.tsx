import React from 'react';
import { Img, Loop, OffthreadVideo, useVideoConfig } from 'remotion';
import { useAssetUrl, useReel } from '../lib/context.tsx';

const VIDEO = /\.(mp4|m4v|mov|webm)(\?|#|$)/i;

/**
 * Shows an image, SVG or video asset. Videos shorter than the sequence loop; a missing asset
 * renders a visible error box (validation reports it before rendering).
 */
export const MediaView: React.FC<{
  source: string;
  fit?: 'cover' | 'contain';
  startFrom?: number;
  playbackRate?: number;
  muted?: boolean;
  style?: React.CSSProperties;
}> = ({ source, fit = 'cover', startFrom = 0, playbackRate = 1, muted = true, style }) => {
  const url = useAssetUrl();
  const { media, assets } = useReel();
  const { fps, durationInFrames } = useVideoConfig();
  const src = url(source);
  const mediaStyle: React.CSSProperties = { width: '100%', height: '100%', objectFit: fit, display: 'block', ...style };
  if (!src) return <MissingMedia source={source} />;
  const publicPath = assets[source] ?? source;
  if (VIDEO.test(publicPath)) {
    const info = media[publicPath];
    const trimBefore = Math.round(startFrom * fps);
    const playable = info?.durationSeconds ? Math.floor(((info.durationSeconds - startFrom) * fps) / playbackRate) : null;
    const video = <OffthreadVideo src={src} muted={muted} trimBefore={trimBefore} playbackRate={playbackRate} style={mediaStyle} />;
    if (playable && playable > 0 && playable < durationInFrames) {
      return <Loop durationInFrames={playable}>{video}</Loop>;
    }
    return video;
  }
  return <Img src={src} style={mediaStyle} />;
};

export const MissingMedia: React.FC<{ source: string }> = ({ source }) => (
  <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#3a0d0d', color: '#ffb4b4', fontSize: 28, fontFamily: 'monospace', padding: 24, textAlign: 'center' }}>
    Missing asset: {source}
  </div>
);
