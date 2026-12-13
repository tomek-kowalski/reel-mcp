import React from 'react';
import { AbsoluteFill } from 'remotion';
import type { ReelRenderProps } from '../schemas/render-props.ts';
import { AutoFitText } from './components/AutoFitText.tsx';
import { Background, Vignette } from './components/Background.tsx';
import { useBrandFonts } from './components/FontLoader.tsx';
import { LayoutProbe } from './components/LayoutProbe.tsx';
import { Logo } from './components/Logo.tsx';
import { MediaView } from './components/MediaView.tsx';
import { ReelProvider } from './lib/context.tsx';

function coverTitle(props: ReelRenderProps): string {
  if (props.cover?.title) return props.cover.title;
  for (const s of props.scenes) {
    const p = s.props as Record<string, unknown>;
    for (const key of ['text', 'title', 'name', 'problem']) if (typeof p[key] === 'string') return p[key] as string;
  }
  return props.brand.companyName;
}

function coverMedia(props: ReelRenderProps): { source: string; startFrom: number } | null {
  for (const s of props.scenes) {
    const p = s.props as Record<string, unknown>;
    if (s.type === 'product-intro' && typeof p.image === 'string') return { source: p.image, startFrom: 0 };
  }
  for (const s of props.scenes) {
    const p = s.props as Record<string, unknown>;
    if (s.type === 'video-clip' && typeof p.source === 'string') return { source: p.source, startFrom: Number(p.startFrom ?? 0) + 1 };
    if ((s.type === 'product-demo' || s.type === 'website-demo') && typeof p.source === 'string') return { source: p.source, startFrom: 0 };
  }
  return null;
}

/**
 * Cover image. Profile grids show a centered crop (3:4 on Instagram), so the title and logo
 * stay inside the central region; the full 9:16 frame is used in the Reels viewer.
 */
export const Cover: React.FC<ReelRenderProps> = (props) => {
  const fontsReady = useBrandFonts([props.brand.headingFont, props.brand.bodyFont]);
  const { width, height } = props;
  const gridH = Math.round(width / 0.75);
  const gridTop = Math.round((height - gridH) / 2);
  const media = coverMedia(props);
  const title = coverTitle(props);
  return (
    <ReelProvider value={props}>
      <AbsoluteFill>
        <Background spec={props.cover?.background ?? undefined} seed={1} />
        {media && (
          <div style={{ position: 'absolute', top: gridTop + gridH * 0.38, left: width * 0.14, width: width * 0.72, height: gridH * 0.56, borderRadius: props.brand.cornerRadius, overflow: 'hidden', boxShadow: '0 40px 90px rgba(0,0,0,0.55)', transform: 'rotate(-3deg)' }}>
            <MediaView source={media.source} startFrom={media.startFrom} fit="cover" />
          </div>
        )}
        <Vignette strength={0.3} />
        {fontsReady && (
          <LayoutProbe sceneId="cover" probeFrame={0}>
            <div style={{ position: 'absolute', top: gridTop + gridH * 0.06, left: width * 0.08, width: width * 0.84, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 28 }}>
              {(props.brand.logos.light || props.brand.logos.primary) && <Logo width={Math.round(width * 0.34)} />}
              <AutoFitText text={title} probeKey="cover:title" width={width * 0.84} height={gridH * 0.26} max={100} min={48} style={{ textShadow: '0 8px 30px rgba(0,0,0,0.5)' }} />
            </div>
          </LayoutProbe>
        )}
      </AbsoluteFill>
    </ReelProvider>
  );
};
