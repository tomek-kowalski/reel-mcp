import React from 'react';
import { interpolate } from 'remotion';
import type { AnimationPreset } from '../../../schemas/src/scenes.ts';
import { AutoFitText } from '../components/AutoFitText.tsx';
import { Logo } from '../components/Logo.tsx';
import { MediaView } from '../components/MediaView.tsx';
import { useFonts, useReel, useSafeArea } from '../lib/context.tsx';
import { entranceStyle } from '../lib/motion.ts';
import { EmphasisText, StaggerWords, Typewriter } from '../primitives/text.tsx';
import { useAnim, SafeBox, Card, type SceneProps } from './shared.tsx';

/** Headline whose entrance follows the preset (typewriter/stagger handled per word/char). */
const AnimatedHeadline: React.FC<{ text: string; preset: AnimationPreset; probeKey: string; width: number; height: number; max: number; emphasis?: string[]; delay?: number }> = ({
  text,
  preset,
  probeKey,
  width,
  height,
  max,
  emphasis = [],
  delay = 0,
}) => {
  const { p } = useAnim();
  const content =
    preset === 'typewriter' ? <Typewriter text={text} delay={delay} /> : preset === 'stagger' ? <StaggerWords text={text} delay={delay} /> : <EmphasisText text={text} emphasis={emphasis} delay={delay + 8} />;
  return (
    <div style={entranceStyle(preset, p(delay))}>
      <AutoFitText text={text} probeKey={probeKey} width={width} height={height} max={max} min={48}>
        {content}
      </AutoFitText>
    </div>
  );
};

export const HookScene: React.FC<SceneProps<{ text: string; subtext?: string; emphasis: string[]; animation: AnimationPreset; layout: 'center' | 'top' | 'bottom'; media?: { source: string; fit: 'cover' | 'contain'; startFrom: number; playbackRate: number; muted: boolean } }>> = ({ id, props }) => {
  const safe = useSafeArea();
  const { brand } = useReel();
  const { frame, p } = useAnim();
  const justify = props.layout === 'top' ? 'flex-start' : props.layout === 'bottom' ? 'flex-end' : 'center';
  return (
    <>
      {props.media && (
        <div style={{ position: 'absolute', inset: 0, opacity: 0.55 }}>
          <MediaView {...props.media} fit="cover" />
        </div>
      )}
      <SafeBox justify={justify}>
        <AnimatedHeadline text={props.text} preset={props.animation} probeKey={`${id}:text`} width={safe.width} height={safe.height * 0.6} max={112} emphasis={props.emphasis} />
        {props.subtext && (
          <div style={{ marginTop: 36, ...entranceStyle('fade', p(14)) }}>
            <AutoFitText text={props.subtext} probeKey={`${id}:subtext`} width={safe.width * 0.9} height={safe.height * 0.22} max={50} min={36} heading={false} color={brand.colors.mutedText} lineHeight={1.3} />
          </div>
        )}
        <div style={{ marginTop: 40, height: 10, width: interpolate(frame, [10, 40], [0, 220], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }), borderRadius: 5, background: brand.colors.accent }} />
      </SafeBox>
    </>
  );
};

export const TitleScene: React.FC<SceneProps<{ title: string; subtitle?: string; eyebrow?: string; animation: AnimationPreset }>> = ({ id, props }) => {
  const safe = useSafeArea();
  const { brand } = useReel();
  const fonts = useFonts();
  const { p } = useAnim();
  return (
    <SafeBox>
      {props.eyebrow && (
        <div data-reels-text={`${id}:eyebrow`} data-text={props.eyebrow} style={{ ...entranceStyle('fade', p(0)), fontFamily: fonts.body, fontSize: 34, fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase', color: brand.colors.accent, marginBottom: 28 }}>
          {props.eyebrow}
        </div>
      )}
      <AnimatedHeadline text={props.title} preset={props.animation} probeKey={`${id}:title`} width={safe.width} height={safe.height * 0.5} max={104} delay={4} />
      {props.subtitle && (
        <div style={{ marginTop: 32, ...entranceStyle('slide-up', p(12)) }}>
          <AutoFitText text={props.subtitle} probeKey={`${id}:subtitle`} width={safe.width * 0.92} height={safe.height * 0.25} max={52} min={36} heading={false} color={brand.colors.mutedText} lineHeight={1.3} />
        </div>
      )}
    </SafeBox>
  );
};

export const CtaScene: React.FC<SceneProps<{ text: string; subtext?: string; button?: string; url?: string; animation: AnimationPreset; showLogo: boolean }>> = ({ id, props }) => {
  const safe = useSafeArea();
  const { brand } = useReel();
  const fonts = useFonts();
  const { frame, p } = useAnim();
  const pulse = 1 + Math.sin(frame / 7) * 0.025 * Math.min(1, Math.max(0, (frame - 25) / 10));
  return (
    <SafeBox>
      {props.showLogo && (
        <div style={{ marginBottom: 50, ...entranceStyle('fade', p(0)) }}>
          <Logo width={Math.round(safe.width * 0.42)} />
        </div>
      )}
      <AnimatedHeadline text={props.text} preset={props.animation} probeKey={`${id}:text`} width={safe.width} height={safe.height * 0.34} max={96} delay={4} />
      {props.subtext && (
        <div style={{ marginTop: 26, ...entranceStyle('fade', p(10)) }}>
          <AutoFitText text={props.subtext} probeKey={`${id}:subtext`} width={safe.width * 0.9} height={safe.height * 0.16} max={46} min={34} heading={false} color={brand.colors.mutedText} />
        </div>
      )}
      {(props.button || props.url) && (
        <div style={{ marginTop: 50, transform: `scale(${pulse})`, ...entranceStyle('spring-pop', p(16)) }}>
          <Card accent style={{ padding: '30px 64px', borderRadius: 999 }}>
            <div data-reels-text={`${id}:button`} data-text={props.button ?? props.url} style={{ fontFamily: fonts.heading, fontWeight: 800, fontSize: 52, color: brand.colors.text, whiteSpace: 'nowrap' }}>
              {props.button ?? props.url}
            </div>
          </Card>
          {props.button && props.url && (
            <div data-reels-text={`${id}:url`} data-text={props.url} style={{ marginTop: 22, textAlign: 'center', fontFamily: fonts.body, fontSize: 38, fontWeight: 600, color: brand.colors.text }}>
              {props.url}
            </div>
          )}
        </div>
      )}
    </SafeBox>
  );
};

export const OutroScene: React.FC<SceneProps<{ text?: string; showLogo: boolean; showHandles: boolean; showWebsite: boolean }>> = ({ id, props }) => {
  const safe = useSafeArea();
  const { brand } = useReel();
  const fonts = useFonts();
  const { p } = useAnim();
  return (
    <SafeBox>
      {props.showLogo && (
        <div style={entranceStyle('scale', p(0))}>
          <Logo width={Math.round(safe.width * 0.55)} />
        </div>
      )}
      {props.text && (
        <div style={{ marginTop: 44, ...entranceStyle('fade', p(8)) }}>
          <AutoFitText text={props.text} probeKey={`${id}:text`} width={safe.width} height={safe.height * 0.25} max={64} min={36} />
        </div>
      )}
      {props.showWebsite && brand.website && (
        <div data-reels-text={`${id}:website`} data-text={brand.website} style={{ marginTop: 40, fontFamily: fonts.body, fontSize: 44, fontWeight: 700, color: brand.colors.accent, ...entranceStyle('slide-up', p(12)) }}>
          {brand.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
        </div>
      )}
      {props.showHandles && brand.handles.length > 0 && (
        <div style={{ marginTop: 26, display: 'flex', gap: 28, flexWrap: 'wrap', justifyContent: 'center', ...entranceStyle('fade', p(18)) }}>
          {brand.handles.slice(0, 3).map((h) => (
            <div key={h.network} data-reels-text={`${id}:handle-${h.network}`} data-text={h.handle} style={{ fontFamily: fonts.body, fontSize: 34, color: brand.colors.mutedText }}>
              {h.handle}
            </div>
          ))}
        </div>
      )}
    </SafeBox>
  );
};

export const LogoRevealScene: React.FC<SceneProps<{ logo?: string; tagline?: string; style: 'scale' | 'mask' | 'blur' | 'spin' }>> = ({ id, props }) => {
  const safe = useSafeArea();
  const { brand } = useReel();
  const { frame, p } = useAnim();
  const k = p(0);
  const style: React.CSSProperties =
    props.style === 'mask'
      ? entranceStyle('mask', k)
      : props.style === 'blur'
        ? entranceStyle('blur-in', k)
        : props.style === 'spin'
          ? { transform: `rotate(${(1 - k) * -180}deg) scale(${k})`, opacity: Math.min(1, k * 1.5) }
          : entranceStyle('spring-pop', k);
  const ring = interpolate(frame, [0, 30], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <SafeBox>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ position: 'absolute', width: safe.width * 0.9 * ring, height: safe.width * 0.9 * ring, borderRadius: '50%', border: `3px solid ${brand.colors.accent}`, opacity: 1 - ring * 0.8 }} />
        <div style={style}>
          <Logo width={Math.round(safe.width * 0.62)} source={props.logo} />
        </div>
      </div>
      {props.tagline && (
        <div style={{ marginTop: 60, ...entranceStyle('slide-up', p(14)) }}>
          <AutoFitText text={props.tagline} probeKey={`${id}:tagline`} width={safe.width * 0.9} height={safe.height * 0.2} max={54} min={34} heading={false} color={brand.colors.mutedText} />
        </div>
      )}
    </SafeBox>
  );
};
