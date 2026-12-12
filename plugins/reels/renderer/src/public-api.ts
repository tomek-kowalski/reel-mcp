/**
 * API for custom compositions written in a project's compositions/ folder. Import it as
 * `import { useReel, Slide } from '@reels/renderer';` (the bundler maps the alias).
 */
export * from './primitives/index.ts';
export { AutoFitText } from './components/AutoFitText.tsx';
export { Background, Vignette } from './components/Background.tsx';
export { MediaView } from './components/MediaView.tsx';
export { Mockup, mockupContentSize } from './components/Mockups.tsx';
export { Logo } from './components/Logo.tsx';
export { useReel, useAssetUrl, useSafeArea, useFonts } from './lib/context.tsx';
export { entranceStyle, progress, springConfig, linear } from './lib/motion.ts';
export { SafeBox, Card, useAnim } from './scenes/shared.tsx';
export type { CustomSceneProps } from './custom-registry.ts';
