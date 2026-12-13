import React from 'react';
import { Easing, interpolate, Sequence } from 'remotion';
import type { RecordingTimeline } from '../../schemas/render-props.ts';
import { AutoFitText } from '../components/AutoFitText.tsx';
import { MediaView } from '../components/MediaView.tsx';
import { Mockup, mockupContentSize, type MockupKind } from '../components/Mockups.tsx';
import { useFonts, useReel, useSafeArea } from '../lib/context.tsx';
import { entranceStyle } from '../lib/motion.ts';
import { CursorHighlight } from '../primitives/CursorHighlight.tsx';
import { Float } from '../primitives/transforms.tsx';
import { SafeBox, useAnim, useMediaRegion, type SceneProps } from './shared.tsx';

function useAspect(source: string, fallback: number): number {
  const { media, assets, timelines } = useReel();
  const info = media[assets[source] ?? source];
  if (info?.width && info.height) return info.width / info.height;
  const tl: RecordingTimeline | undefined = timelines[source];
  if (tl) return tl.viewport.width / tl.viewport.height;
  return fallback;
}

/** Scale/translate for zoom keyframes (focus point stays centered while zooming). */
function zoomTransform(frame: number, fps: number, keys: Array<{ at: number; scale: number; x: number; y: number }>): string {
  if (keys.length === 0) return 'none';
  const sorted = [...keys].sort((a, b) => a.at - b.at);
  const frames = [0, ...sorted.map((k) => Math.round(k.at * fps))];
  const scales = [1, ...sorted.map((k) => k.scale)];
  const xs = [0.5, ...sorted.map((k) => k.x)];
  const ys = [0.5, ...sorted.map((k) => k.y)];
  // interpolate requires strictly increasing input; drop duplicates.
  const idx = frames.map((f, i) => (i === 0 || f > frames[i - 1]! ? i : -1)).filter((i) => i >= 0);
  const pick = (arr: number[]) => idx.map((i) => arr[i]!);
  if (idx.length < 2) return 'none';
  const opts = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const, easing: Easing.inOut(Easing.cubic) };
  const s = interpolate(frame, pick(frames), pick(scales), opts);
  const x = interpolate(frame, pick(frames), pick(xs), opts);
  const y = interpolate(frame, pick(frames), pick(ys), opts);
  return `translate(${(0.5 - x) * (s - 1) * 100}%, ${(0.5 - y) * (s - 1) * 100}%) scale(${s})`;
}

type DemoProps = {
  source: string;
  startFrom: number;
  playbackRate: number;
  mockup: MockupKind;
  caption?: string;
  zoom: Array<{ at: number; scale: number; x: number; y: number }>;
  cursor?: { timeline?: string; highlightClicks: boolean; draw: boolean };
  tilt: boolean;
  muted: boolean;
  url?: string;
};

export const ProductDemoScene: React.FC<SceneProps<DemoProps>> = ({ id, props }) => {
  const { frame, fps, p } = useAnim();
  const { timelines } = useReel();
  const region = useMediaRegion(Boolean(props.caption));
  const aspect = useAspect(props.source, props.mockup === 'browser' || props.mockup === 'laptop' ? 16 / 10 : 9 / 19.5);
  const size = mockupContentSize(props.mockup, region.width, region.height, aspect);
  const timeline = (props.cursor?.timeline ? timelines[props.cursor.timeline] : undefined) ?? timelines[props.source];
  return (
    <>
      {props.caption && (
        <div style={{ position: 'absolute', top: region.captionTop, left: 0, right: 0, display: 'flex', justifyContent: 'center', ...entranceStyle('slide-down', p(4), 60) }}>
          <AutoFitText text={props.caption} probeKey={`${id}:caption`} width={region.width * 0.9} height={region.captionHeight} max={68} min={40} />
        </div>
      )}
      <div style={{ position: 'absolute', top: region.top, left: region.left, width: region.width, height: region.height, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Float amplitude={props.tilt ? 8 : 4}>
          <Mockup kind={props.mockup} width={size.width} height={size.height} url={props.url} tilt={props.tilt}>
            <div style={{ position: 'absolute', inset: 0, transform: zoomTransform(frame, fps, props.zoom), transformOrigin: '50% 50%' }}>
              <MediaView source={props.source} fit="cover" startFrom={props.startFrom} playbackRate={props.playbackRate} muted={props.muted} />
              {timeline && (props.cursor?.highlightClicks !== false || props.cursor?.draw) && (
                <CursorHighlight
                  timeline={timeline}
                  startFrom={props.startFrom}
                  playbackRate={props.playbackRate}
                  boxWidth={size.width}
                  boxHeight={size.height}
                  highlightClicks={props.cursor?.highlightClicks ?? true}
                  drawCursor={props.cursor?.draw ?? false}
                />
              )}
            </div>
          </Mockup>
        </Float>
      </div>
    </>
  );
};

export const WebsiteDemoScene: React.FC<SceneProps<DemoProps>> = (p) => <ProductDemoScene {...p} />;

export const ProductIntroScene: React.FC<SceneProps<{ name: string; tagline?: string; image?: string; mockup: MockupKind }>> = ({ id, props }) => {
  const safe = useSafeArea();
  const { brand, height } = useReel();
  const { p } = useAnim();
  const aspect = useAspect(props.image ?? '', 1);
  const box = mockupContentSize(props.mockup, safe.width * 0.9, height * 0.42, aspect);
  return (
    <SafeBox justify="space-between">
      <div style={{ ...entranceStyle('slide-down', p(0), 80), display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <AutoFitText text={props.name} probeKey={`${id}:name`} width={safe.width} height={safe.height * 0.22} max={96} />
        {props.tagline && (
          <div style={{ marginTop: 18 }}>
            <AutoFitText text={props.tagline} probeKey={`${id}:tagline`} width={safe.width * 0.92} height={safe.height * 0.14} max={46} min={34} heading={false} color={brand.colors.mutedText} />
          </div>
        )}
      </div>
      {props.image && (
        <Float>
          <Mockup kind={props.mockup} width={box.width} height={box.height} tilt delay={6}>
            <MediaView source={props.image} fit={props.mockup === 'none' ? 'contain' : 'cover'} />
          </Mockup>
        </Float>
      )}
    </SafeBox>
  );
};

export const GalleryScene: React.FC<SceneProps<{ images: Array<{ source: string; caption?: string }>; layout: 'carousel' | 'grid' | 'ken-burns' | 'stack' }>> = ({ id, props, durationInFrames }) => {
  const { width, height, brand } = useReel();
  const safe = useSafeArea();
  const { frame, p } = useAnim();
  const n = props.images.length;
  if (props.layout === 'grid') {
    const cols = n <= 4 ? 2 : 3;
    const gap = 18;
    const w = (width * 0.9 - gap * (cols - 1)) / cols;
    return (
      <div style={{ position: 'absolute', top: height * 0.12, left: width * 0.05, width: width * 0.9, display: 'flex', flexWrap: 'wrap', gap }}>
        {props.images.map((img, i) => (
          <div key={i} style={{ width: w, height: w * 1.25, borderRadius: brand.cornerRadius, overflow: 'hidden', ...entranceStyle('scale', p(i * 4)) }}>
            <MediaView source={img.source} fit="cover" />
          </div>
        ))}
      </div>
    );
  }
  const per = Math.floor(durationInFrames / n);
  return (
    <>
      {props.images.map((img, i) => (
        <Sequence key={i} from={i * per} durationInFrames={i === n - 1 ? durationInFrames - i * per : per + 8} layout="none">
          <GallerySlide img={img} layout={props.layout} index={i} sceneId={id} />
        </Sequence>
      ))}
      <div style={{ position: 'absolute', bottom: safe.bottom - 50, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 12 }}>
        {props.images.map((_, i) => (
          <div key={i} style={{ width: Math.floor(frame / per) === i ? 40 : 14, height: 14, borderRadius: 7, background: Math.floor(frame / per) === i ? brand.colors.accent : 'rgba(255,255,255,0.4)' }} />
        ))}
      </div>
    </>
  );
};

const GallerySlide: React.FC<{ img: { source: string; caption?: string }; layout: string; index: number; sceneId: string }> = ({ img, layout, index, sceneId }) => {
  const { frame, durationInFrames, p } = useAnim();
  const { width, height, brand } = useReel();
  const safe = useSafeArea();
  const enter = p(0);
  const scale = layout === 'ken-burns' ? interpolate(frame, [0, durationInFrames], [1.04, 1.16]) : 1;
  const x = layout === 'carousel' ? (1 - enter) * width : 0;
  const rot = layout === 'stack' ? (index % 2 === 0 ? -4 : 4) * (1 - enter * 0.6) : 0;
  const inset = layout === 'ken-burns' ? 0 : width * 0.08;
  return (
    <>
      <div
        style={{
          position: 'absolute',
          top: layout === 'ken-burns' ? 0 : height * 0.14,
          left: inset,
          width: width - inset * 2,
          height: layout === 'ken-burns' ? height : height * 0.6,
          overflow: 'hidden',
          borderRadius: layout === 'ken-burns' ? 0 : brand.cornerRadius,
          transform: `translateX(${x}px) rotate(${rot}deg)`,
          opacity: layout === 'ken-burns' ? Math.min(1, enter * 2) : 1,
          boxShadow: layout === 'ken-burns' ? undefined : '0 30px 80px rgba(0,0,0,0.5)',
        }}
      >
        <div style={{ width: '100%', height: '100%', transform: `scale(${scale})` }}>
          <MediaView source={img.source} fit="cover" />
        </div>
      </div>
      {img.caption && (
        <div style={{ position: 'absolute', top: height - safe.bottom - 170, left: safe.left, width: safe.width, display: 'flex', justifyContent: 'center', ...entranceStyle('slide-up', p(6), 50) }}>
          <AutoFitText text={img.caption} probeKey={`${sceneId}:caption-${index}`} width={safe.width} height={150} max={60} min={36} style={{ background: 'rgba(0,0,0,0.58)', borderRadius: 22, padding: '10px 18px', boxDecorationBreak: 'clone', width: 'auto', maxWidth: safe.width }} />
        </div>
      )}
    </>
  );
};

export const SplitScreenScene: React.FC<SceneProps<{ first: { source: string; label?: string }; second: { source: string; label?: string }; orientation: 'vertical' | 'horizontal' }>> = ({ id, props }) => {
  const { width, height, brand } = useReel();
  const fonts = useFonts();
  const { p } = useAnim();
  const vertical = props.orientation === 'vertical';
  const panes = [props.first, props.second];
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: vertical ? 'column' : 'row', gap: 10, background: brand.colors.background }}>
      {panes.map((pane, i) => (
        <div key={i} style={{ position: 'relative', flex: 1, overflow: 'hidden', ...entranceStyle(vertical ? (i === 0 ? 'slide-down' : 'slide-up') : i === 0 ? 'slide-right' : 'slide-left', p(i * 5), vertical ? height / 3 : width / 3) }}>
          <MediaView source={pane.source} fit="cover" />
          {pane.label && (
            <div
              data-reels-text={`${id}:label-${i}`}
              data-text={pane.label}
              style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', [i === 0 ? 'bottom' : 'top']: 40, background: brand.colors.primary, color: brand.colors.text, fontFamily: fonts.heading, fontWeight: 800, fontSize: 44, padding: '12px 30px', borderRadius: 999, whiteSpace: 'nowrap' }}
            >
              {pane.label}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

export const BeforeAfterScene: React.FC<SceneProps<{ before: { source: string; label?: string }; after: { source: string; label?: string }; mode: 'wipe' | 'split' | 'sequence' }>> = ({ id, props, durationInFrames }) => {
  const { width, height, brand } = useReel();
  const fonts = useFonts();
  const { frame } = useAnim();
  if (props.mode === 'split') return <SplitScreenScene id={id} index={0} durationInFrames={durationInFrames} props={{ first: props.before, second: props.after, orientation: 'vertical' }} />;
  const wipe =
    props.mode === 'wipe'
      ? interpolate(frame, [durationInFrames * 0.3, durationInFrames * 0.7], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) })
      : frame > durationInFrames / 2
        ? 1
        : 0;
  const label = (text: string | undefined, side: 'left' | 'right', show: number) =>
    text ? (
      <div data-reels-text={`${id}:label-${side}`} data-text={text} style={{ position: 'absolute', top: height * 0.16, [side]: width * 0.07, opacity: show, background: 'rgba(0,0,0,0.6)', color: '#fff', fontFamily: fonts.heading, fontWeight: 800, fontSize: 44, padding: '10px 26px', borderRadius: 14 }}>
        {text}
      </div>
    ) : null;
  return (
    <>
      <div style={{ position: 'absolute', inset: 0 }}>
        <MediaView source={props.before.source} fit="cover" />
      </div>
      <div style={{ position: 'absolute', inset: 0, clipPath: `inset(0 0 0 ${(1 - wipe) * 100}%)` }}>
        <MediaView source={props.after.source} fit="cover" />
      </div>
      {props.mode === 'wipe' && wipe > 0 && wipe < 1 && <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${(1 - wipe) * 100}%`, width: 8, marginLeft: -4, background: brand.colors.accent, boxShadow: '0 0 30px rgba(0,0,0,0.6)' }} />}
      {label(props.before.label, 'left', 1 - wipe)}
      {label(props.after.label, 'right', wipe)}
    </>
  );
};
