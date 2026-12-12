import React from 'react';
import { Easing, interpolate } from 'remotion';
import type { AnimationPreset } from '../../../schemas/src/scenes.ts';
import { AutoFitText } from '../components/AutoFitText.tsx';
import { MediaView } from '../components/MediaView.tsx';
import { publicUrl, useFonts, useReel, useSafeArea } from '../lib/context.tsx';
import { entranceStyle, staggerFrames } from '../lib/motion.ts';
import { AnimatedCounter } from '../primitives/Counter.tsx';
import { asText, Card, SafeBox, useAnim, type SceneProps } from './shared.tsx';

export const FeaturesScene: React.FC<SceneProps<{ title?: string; items: Array<string | { text: string; icon?: string; media?: string }>; layout: 'list' | 'cards' | 'grid'; animation: AnimationPreset }>> = ({ id, props }) => {
  const safe = useSafeArea();
  const { brand } = useReel();
  const fonts = useFonts();
  const { fps, energy, p } = useAnim();
  const step = staggerFrames(energy, fps) * 2;
  const titleH = props.title ? safe.height * 0.2 : 0;
  const n = props.items.length;
  const gap = 22;
  const grid = props.layout === 'grid';
  const cols = grid ? 2 : 1;
  const rows = Math.ceil(n / cols);
  const itemH = Math.min(200, (safe.height - titleH - gap * (rows + 1)) / rows);
  const itemW = grid ? (safe.width - gap) / 2 : safe.width;
  const preset: AnimationPreset = props.animation === 'stagger' ? 'slide-left' : props.animation;
  return (
    <SafeBox justify="center">
      {props.title && (
        <div style={{ marginBottom: 30, ...entranceStyle('fade', p(0)) }}>
          <AutoFitText text={props.title} probeKey={`${id}:title`} width={safe.width} height={titleH - 30} max={76} min={42} />
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap, width: safe.width }}>
        {props.items.map((item, i) => {
          const text = asText(item);
          const icon = typeof item === 'object' ? item.icon : undefined;
          const k = p(6 + i * step);
          const check = interpolate(k, [0.4, 1], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          return (
            <div key={i} style={{ width: itemW, ...entranceStyle(preset, k, 160) }}>
              <Card accent={props.layout === 'cards' && i === 0} style={{ height: itemH, display: 'flex', flexDirection: grid ? 'column' : 'row', alignItems: 'center', justifyContent: grid ? 'center' : 'flex-start', gap: 26, padding: '0 34px' }}>
                <div style={{ flex: 'none', width: 74, height: 74, borderRadius: 37, background: brand.colors.accent, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 40, color: brand.colors.background, fontFamily: fonts.heading, fontWeight: 900, transform: `scale(${0.6 + 0.4 * check})` }}>
                  {icon ?? (
                    <svg width={40} height={40} viewBox="0 0 24 24">
                      <path d="M4 12.5l5 5L20 6.5" fill="none" stroke={brand.colors.background} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={30} strokeDashoffset={30 * (1 - check)} />
                    </svg>
                  )}
                </div>
                <AutoFitText text={text} probeKey={`${id}:item-${i}`} width={grid ? itemW - 60 : itemW - 74 - 26 - 68} height={grid ? itemH - 110 : itemH - 30} max={grid ? 44 : 54} min={32} align={grid ? 'center' : 'left'} lineHeight={1.15} />
              </Card>
            </div>
          );
        })}
      </div>
    </SafeBox>
  );
};

export const ProblemSolutionScene: React.FC<SceneProps<{ problem: string; solution: string; problemMedia?: string; solutionMedia?: string; split: number }>> = ({ id, props, durationInFrames }) => {
  const safe = useSafeArea();
  const { brand } = useReel();
  const fonts = useFonts();
  const { frame, p } = useAnim();
  const switchAt = Math.round(durationInFrames * props.split);
  const showSolution = frame >= switchAt;
  const local = showSolution ? frame - switchAt : frame;
  const k = p(showSolution ? switchAt : 0);
  const strike = interpolate(frame, [switchAt - 12, switchAt - 2], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const media = showSolution ? props.solutionMedia : props.problemMedia;
  const label = showSolution ? '✓' : '✕';
  return (
    <>
      {media && (
        <div style={{ position: 'absolute', inset: 0, opacity: 0.35 }}>
          <MediaView source={media} fit="cover" />
        </div>
      )}
      <div style={{ position: 'absolute', inset: 0, background: showSolution ? 'transparent' : `linear-gradient(180deg, rgba(120,0,0,0.25), rgba(0,0,0,0.4))` }} />
      <SafeBox>
        <div style={{ width: 150, height: 150, borderRadius: 75, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 90, fontFamily: fonts.heading, fontWeight: 900, color: '#fff', background: showSolution ? brand.colors.accent : '#d64545', transform: `scale(${interpolate(local, [0, 12], [0.4, 1], { extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2)) })})`, marginBottom: 50 }}>
          {label}
        </div>
        <div style={{ position: 'relative', ...entranceStyle('slide-up', k) }}>
          <AutoFitText text={showSolution ? props.solution : props.problem} probeKey={`${id}:${showSolution ? 'solution' : 'problem'}`} width={safe.width} height={safe.height * 0.45} max={86} min={44} color={showSolution ? brand.colors.text : '#ffe1e1'} />
          {!showSolution && strike > 0 && <div style={{ position: 'absolute', left: 0, top: '50%', height: 8, width: `${strike * 100}%`, background: '#ff6b6b', borderRadius: 4 }} />}
        </div>
      </SafeBox>
    </>
  );
};

export const ComparisonScene: React.FC<SceneProps<{ title?: string; left: { label: string; items: string[] }; right: { label: string; items: string[] }; highlight: 'left' | 'right' | 'none' }>> = ({ id, props }) => {
  const safe = useSafeArea();
  const { brand } = useReel();
  const fonts = useFonts();
  const { fps, energy, p } = useAnim();
  const colW = (safe.width - 24) / 2;
  const column = (side: 'left' | 'right', col: { label: string; items: string[] }, delay: number) => {
    const hl = props.highlight === side;
    return (
      <Card accent={hl} style={{ width: colW, padding: '34px 26px', display: 'flex', flexDirection: 'column', gap: 22, ...entranceStyle(side === 'left' ? 'slide-right' : 'slide-left', p(delay), 120) }}>
        <AutoFitText text={col.label} probeKey={`${id}:${side}-label`} width={colW - 52} height={110} max={52} min={34} />
        {col.items.map((it, i) => (
          <div key={i} style={{ display: 'flex', gap: 14, alignItems: 'flex-start', ...entranceStyle('fade', p(delay + 8 + i * staggerFrames(energy, fps))) }}>
            <div style={{ flex: 'none', fontSize: 36, lineHeight: '44px', color: hl ? brand.colors.text : brand.colors.mutedText, fontFamily: fonts.heading }}>{hl ? '✓' : '•'}</div>
            <AutoFitText text={it} probeKey={`${id}:${side}-${i}`} width={colW - 52 - 40} height={100} max={36} min={28} heading={false} align="left" color={hl ? brand.colors.text : brand.colors.mutedText} lineHeight={1.2} />
          </div>
        ))}
      </Card>
    );
  };
  return (
    <SafeBox>
      {props.title && (
        <div style={{ marginBottom: 34, ...entranceStyle('fade', p(0)) }}>
          <AutoFitText text={props.title} probeKey={`${id}:title`} width={safe.width} height={safe.height * 0.18} max={72} min={40} />
        </div>
      )}
      <div style={{ display: 'flex', gap: 24, alignItems: 'stretch' }}>
        {column('left', props.left, 4)}
        {column('right', props.right, 10)}
      </div>
    </SafeBox>
  );
};

export const TestimonialScene: React.FC<SceneProps<{ quote: string; author: string; role?: string; avatar?: string; provenance: string }>> = ({ id, props }) => {
  const safe = useSafeArea();
  const { brand, assets } = useReel();
  const fonts = useFonts();
  const { p } = useAnim();
  const avatar = props.avatar ? publicUrl(assets[props.avatar] ?? props.avatar) : null;
  return (
    <SafeBox>
      <div style={{ fontSize: 220, lineHeight: 0.6, color: brand.colors.accent, fontFamily: 'Georgia, serif', ...entranceStyle('scale', p(0)) }}>“</div>
      <div style={entranceStyle('blur-in', p(4))}>
        <AutoFitText text={props.quote} probeKey={`${id}:quote`} width={safe.width} height={safe.height * 0.5} max={64} min={36} heading={false} weight={600} lineHeight={1.3} style={{ fontStyle: 'italic' }} />
      </div>
      <div style={{ marginTop: 44, display: 'flex', alignItems: 'center', gap: 24, ...entranceStyle('slide-up', p(14)) }}>
        {avatar && <img src={avatar} style={{ width: 110, height: 110, borderRadius: 55, objectFit: 'cover', border: `4px solid ${brand.colors.accent}` }} />}
        <div>
          <div data-reels-text={`${id}:author`} data-text={props.author} style={{ fontFamily: fonts.heading, fontWeight: 800, fontSize: 42, color: brand.colors.text }}>
            {props.author}
          </div>
          {props.role && (
            <div data-reels-text={`${id}:role`} data-text={props.role} style={{ fontFamily: fonts.body, fontSize: 32, color: brand.colors.mutedText }}>
              {props.role}
            </div>
          )}
        </div>
      </div>
    </SafeBox>
  );
};

export const StatisticsScene: React.FC<SceneProps<{ title?: string; items: Array<{ value: number; decimals: number; prefix: string; suffix: string; label: string }>; provenance: string }>> = ({ id, props }) => {
  const safe = useSafeArea();
  const { brand } = useReel();
  const fonts = useFonts();
  const { fps, energy, p } = useAnim();
  const step = staggerFrames(energy, fps) * 2;
  return (
    <SafeBox>
      {props.title && (
        <div style={{ marginBottom: 40, ...entranceStyle('fade', p(0)) }}>
          <AutoFitText text={props.title} probeKey={`${id}:title`} width={safe.width} height={safe.height * 0.18} max={70} min={40} />
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 30, width: safe.width }}>
        {props.items.map((it, i) => (
          <Card key={i} style={{ padding: '30px 40px', ...entranceStyle('slide-up', p(4 + i * step)) }}>
            <div data-reels-text={`${id}:value-${i}`} data-text={`${it.prefix}${it.value}${it.suffix}`} style={{ fontFamily: fonts.heading, fontWeight: 900, fontSize: 120, lineHeight: 1, color: brand.colors.accent }}>
              <AnimatedCounter value={it.value} decimals={it.decimals} prefix={it.prefix} suffix={it.suffix} delay={4 + i * step} />
            </div>
            <div style={{ marginTop: 10 }}>
              <AutoFitText text={it.label} probeKey={`${id}:label-${i}`} width={safe.width - 80} height={100} max={40} min={30} heading={false} align="left" color={brand.colors.mutedText} />
            </div>
          </Card>
        ))}
      </div>
    </SafeBox>
  );
};
