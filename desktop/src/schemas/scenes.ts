import { z } from 'zod';
import { assetRefSchema, colorSchema, localizedTextSchema, positionSchema } from './common.ts';

export const animationPresetSchema = z.enum([
  'none',
  'fade',
  'slide-up',
  'slide-down',
  'slide-left',
  'slide-right',
  'scale',
  'zoom',
  'spring-pop',
  'reveal',
  'mask',
  'typewriter',
  'stagger',
  'highlight',
  'blur-in',
]);
export type AnimationPreset = z.infer<typeof animationPresetSchema>;

export const transitionSchema = z.object({
  type: z.enum(['none', 'fade', 'slide', 'wipe', 'flip', 'zoom', 'clock-wipe']),
  /** Seconds. The transition overlaps the end of this scene and the start of the next. */
  duration: z.number().min(0).max(3).default(0.5),
  direction: z.enum(['from-left', 'from-right', 'from-top', 'from-bottom']).default('from-right'),
});
export type Transition = z.infer<typeof transitionSchema>;

export const backgroundSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('brand') }),
  z.object({ type: z.literal('solid'), color: colorSchema }),
  z.object({
    type: z.literal('gradient'),
    colors: z.array(colorSchema).min(2).max(5),
    angle: z.number().default(160),
    /** Degrees the gradient rotates over the scene; frame-based, deterministic. */
    animate: z.number().default(0),
  }),
  z.object({
    type: z.literal('image'),
    source: assetRefSchema,
    fit: z.enum(['cover', 'contain']).default('cover'),
    kenBurns: z.boolean().default(false),
    dim: z.number().min(0).max(1).default(0),
    blur: z.number().min(0).max(60).default(0),
  }),
  z.object({
    type: z.literal('video'),
    source: assetRefSchema,
    startFrom: z.number().min(0).default(0),
    muted: z.boolean().default(true),
    dim: z.number().min(0).max(1).default(0.25),
    blur: z.number().min(0).max(60).default(0),
  }),
  z.object({ type: z.literal('mesh'), colors: z.array(colorSchema).min(2).max(4) }),
]);
export type Background = z.infer<typeof backgroundSchema>;

export const zoomKeyframeSchema = z.object({
  /** Seconds from the start of the scene. */
  at: z.number().min(0),
  scale: z.number().min(1).max(4),
  /** Focus point as fractions of the media size (0..1). */
  x: z.number().min(0).max(1).default(0.5),
  y: z.number().min(0).max(1).default(0.5),
});

export const mediaSchema = z.object({
  source: assetRefSchema,
  /** Seconds to skip at the start of a video. */
  startFrom: z.number().min(0).default(0),
  playbackRate: z.number().min(0.25).max(4).default(1),
  fit: z.enum(['cover', 'contain']).default('contain'),
  muted: z.boolean().default(true),
});
export type Media = z.infer<typeof mediaSchema>;

export const mockupSchema = z.enum(['none', 'phone', 'tablet', 'browser', 'laptop']);

export const overlaySchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('text'),
    text: localizedTextSchema,
    position: positionSchema.default('top'),
    from: z.number().min(0).default(0),
    to: z.number().min(0).optional(),
    style: z.enum(['badge', 'plain', 'outline']).default('badge'),
  }),
  z.object({
    type: z.literal('image'),
    source: assetRefSchema,
    position: positionSchema.default('top-right'),
    width: z.number().min(0.05).max(1).default(0.25),
    from: z.number().min(0).default(0),
    to: z.number().min(0).optional(),
  }),
  z.object({
    type: z.literal('pip'),
    source: assetRefSchema,
    position: positionSchema.default('bottom-right'),
    width: z.number().min(0.15).max(0.6).default(0.35),
    shape: z.enum(['rounded', 'circle']).default('rounded'),
    from: z.number().min(0).default(0),
    to: z.number().min(0).optional(),
  }),
  z.object({ type: z.literal('progress'), color: colorSchema.optional() }),
  z.object({ type: z.literal('logo'), position: positionSchema.default('top-left'), width: z.number().default(0.18) }),
]);
export type Overlay = z.infer<typeof overlaySchema>;

export const cursorSchema = z.object({
  /** Recording timeline JSON written by the recorder ("recordings/<id>.timeline.json"). */
  timeline: assetRefSchema.optional(),
  highlightClicks: z.boolean().default(true),
  /** Draw a cursor in the composition (useful when the recording has none). */
  draw: z.boolean().default(false),
});

const baseScene = {
  id: z.string().min(1).regex(/^[a-z0-9][a-z0-9-_]*$/),
  /** Seconds. */
  duration: z.number().min(0.5).max(120),
  background: backgroundSchema.optional(),
  transition: transitionSchema.optional(),
  overlays: z.array(overlaySchema).default([]),
  /** Free-form note kept from the storyboard (not rendered). */
  note: z.string().optional(),
};

const animation = animationPresetSchema.default('slide-up');
const featureItem = z.union([
  localizedTextSchema,
  z.object({ text: localizedTextSchema, icon: z.string().max(4).optional(), media: assetRefSchema.optional() }),
]);

const hookProps = z.object({
  text: localizedTextSchema,
  subtext: localizedTextSchema.optional(),
  emphasis: z.array(z.string()).default([]),
  animation,
  layout: z.enum(['center', 'top', 'bottom']).default('center'),
  media: mediaSchema.optional(),
});
const titleProps = z.object({
  title: localizedTextSchema,
  subtitle: localizedTextSchema.optional(),
  eyebrow: localizedTextSchema.optional(),
  animation,
});
const productIntroProps = z.object({
  name: localizedTextSchema,
  tagline: localizedTextSchema.optional(),
  image: assetRefSchema.optional(),
  mockup: mockupSchema.default('none'),
  animation,
});
const productDemoProps = z.object({
  source: assetRefSchema,
  startFrom: z.number().min(0).default(0),
  playbackRate: z.number().min(0.25).max(4).default(1),
  mockup: mockupSchema.default('phone'),
  caption: localizedTextSchema.optional(),
  zoom: z.array(zoomKeyframeSchema).default([]),
  cursor: cursorSchema.optional(),
  tilt: z.boolean().default(false),
  muted: z.boolean().default(true),
});
const websiteDemoProps = productDemoProps.extend({
  mockup: mockupSchema.default('browser'),
  url: z.string().optional(),
});
const featuresProps = z.object({
  title: localizedTextSchema.optional(),
  items: z.array(featureItem).min(1).max(6),
  layout: z.enum(['list', 'cards', 'grid']).default('list'),
  animation: animationPresetSchema.default('stagger'),
});
const beforeAfterProps = z.object({
  before: z.object({ source: assetRefSchema, label: localizedTextSchema.optional() }),
  after: z.object({ source: assetRefSchema, label: localizedTextSchema.optional() }),
  mode: z.enum(['wipe', 'split', 'sequence']).default('wipe'),
});
const problemSolutionProps = z.object({
  problem: localizedTextSchema,
  solution: localizedTextSchema,
  problemMedia: assetRefSchema.optional(),
  solutionMedia: assetRefSchema.optional(),
  /** Fraction of the scene showing the problem. */
  split: z.number().min(0.2).max(0.8).default(0.45),
});
const comparisonProps = z.object({
  title: localizedTextSchema.optional(),
  left: z.object({ label: localizedTextSchema, items: z.array(localizedTextSchema).min(1).max(6) }),
  right: z.object({ label: localizedTextSchema, items: z.array(localizedTextSchema).min(1).max(6) }),
  highlight: z.enum(['left', 'right', 'none']).default('right'),
});
const galleryProps = z.object({
  images: z.array(z.object({ source: assetRefSchema, caption: localizedTextSchema.optional() })).min(1).max(12),
  layout: z.enum(['carousel', 'grid', 'ken-burns', 'stack']).default('ken-burns'),
});
const splitScreenProps = z.object({
  first: z.object({ source: assetRefSchema, label: localizedTextSchema.optional() }),
  second: z.object({ source: assetRefSchema, label: localizedTextSchema.optional() }),
  orientation: z.enum(['vertical', 'horizontal']).default('vertical'),
});
const testimonialProps = z.object({
  quote: localizedTextSchema,
  author: z.string().min(1),
  role: localizedTextSchema.optional(),
  avatar: assetRefSchema.optional(),
  /** Where the quote comes from (URL, review id, signed consent). Required: no invented testimonials. */
  provenance: z.string().min(3),
});
const statisticsProps = z.object({
  title: localizedTextSchema.optional(),
  items: z
    .array(
      z.object({
        value: z.number(),
        decimals: z.number().int().min(0).max(3).default(0),
        prefix: z.string().default(''),
        suffix: z.string().default(''),
        label: localizedTextSchema,
      }),
    )
    .min(1)
    .max(4),
  /** Where the numbers come from. Required: no invented statistics. */
  provenance: z.string().min(3),
});
const logoRevealProps = z.object({
  logo: assetRefSchema.optional(),
  tagline: localizedTextSchema.optional(),
  style: z.enum(['scale', 'mask', 'blur', 'spin']).default('scale'),
});
const ctaProps = z.object({
  text: localizedTextSchema,
  subtext: localizedTextSchema.optional(),
  button: localizedTextSchema.optional(),
  url: z.string().optional(),
  animation: animationPresetSchema.default('spring-pop'),
  showLogo: z.boolean().default(true),
});
const outroProps = z.object({
  text: localizedTextSchema.optional(),
  showLogo: z.boolean().default(true),
  showHandles: z.boolean().default(true),
  showWebsite: z.boolean().default(true),
});

/**
 * Full-frame clip of the user's own footage. framing decides how horizontal or square footage
 * fills the vertical frame: cover (crop around focusX/focusY), blur (whole frame over a blurred
 * copy), brand (whole frame on the brand background), fit (letterbox), pan (animated reframing
 * across a wide shot), pip (framed window).
 */
const videoClipProps = z.object({
  source: assetRefSchema,
  /** Seconds into the source where the scene starts. */
  startFrom: z.number().min(0).default(0),
  playbackRate: z.number().min(0.5).max(2).default(1),
  framing: z.enum(['cover', 'blur', 'brand', 'fit', 'pan', 'pip']).default('cover'),
  focusX: z.number().min(0).max(1).default(0.5),
  focusY: z.number().min(0).max(1).default(0.5),
  caption: localizedTextSchema.optional(),
  captionPosition: z.enum(['top', 'bottom']).default('top'),
  /** Keep the clip's original sound. */
  muted: z.boolean().default(true),
  volume: z.number().min(0).max(2).default(1),
});

export const sceneSchema = z.discriminatedUnion('type', [
  z.object({ ...baseScene, type: z.literal('hook'), props: hookProps }),
  z.object({ ...baseScene, type: z.literal('title'), props: titleProps }),
  z.object({ ...baseScene, type: z.literal('product-intro'), props: productIntroProps }),
  z.object({ ...baseScene, type: z.literal('product-demo'), props: productDemoProps }),
  z.object({ ...baseScene, type: z.literal('website-demo'), props: websiteDemoProps }),
  z.object({ ...baseScene, type: z.literal('features'), props: featuresProps }),
  z.object({ ...baseScene, type: z.literal('before-after'), props: beforeAfterProps }),
  z.object({ ...baseScene, type: z.literal('problem-solution'), props: problemSolutionProps }),
  z.object({ ...baseScene, type: z.literal('comparison'), props: comparisonProps }),
  z.object({ ...baseScene, type: z.literal('gallery'), props: galleryProps }),
  z.object({ ...baseScene, type: z.literal('split-screen'), props: splitScreenProps }),
  z.object({ ...baseScene, type: z.literal('testimonial'), props: testimonialProps }),
  z.object({ ...baseScene, type: z.literal('statistics'), props: statisticsProps }),
  z.object({ ...baseScene, type: z.literal('logo-reveal'), props: logoRevealProps }),
  z.object({ ...baseScene, type: z.literal('cta'), props: ctaProps }),
  z.object({ ...baseScene, type: z.literal('outro'), props: outroProps }),
  z.object({ ...baseScene, type: z.literal('video-clip'), props: videoClipProps }),
]);
export type Scene = z.infer<typeof sceneSchema>;
export type SceneInput = z.input<typeof sceneSchema>;
export type SceneType = Scene['type'];
export const SCENE_TYPES = sceneSchema.options.map((o) => o.shape.type.value) as SceneType[];
