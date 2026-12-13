import type React from 'react';
import type { SceneType } from '../../schemas/scenes.ts';
import { ComparisonScene, FeaturesScene, ProblemSolutionScene, StatisticsScene, TestimonialScene } from './info-scenes.tsx';
import { BeforeAfterScene, GalleryScene, ProductDemoScene, ProductIntroScene, SplitScreenScene, WebsiteDemoScene } from './media-scenes.tsx';
import type { SceneProps } from './shared.tsx';
import { VideoClipScene } from './VideoClipScene.tsx';
import { CtaScene, HookScene, LogoRevealScene, OutroScene, TitleScene } from './text-scenes.tsx';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const SCENE_COMPONENTS: Record<SceneType, React.FC<SceneProps<any>>> = {
  hook: HookScene,
  title: TitleScene,
  'product-intro': ProductIntroScene,
  'product-demo': ProductDemoScene,
  'website-demo': WebsiteDemoScene,
  features: FeaturesScene,
  'before-after': BeforeAfterScene,
  'problem-solution': ProblemSolutionScene,
  comparison: ComparisonScene,
  gallery: GalleryScene,
  'split-screen': SplitScreenScene,
  testimonial: TestimonialScene,
  statistics: StatisticsScene,
  'logo-reveal': LogoRevealScene,
  cta: CtaScene,
  outro: OutroScene,
  'video-clip': VideoClipScene,
};

/** Scenes that fill the frame with media and draw their own background. */
export const FULL_BLEED: ReadonlySet<SceneType> = new Set(['before-after', 'split-screen', 'video-clip']);
