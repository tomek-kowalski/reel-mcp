import type { ReelRenderProps } from '../schemas/render-props.ts';

/**
 * Props used only when the composition is opened without a project (e.g. bare Remotion Studio).
 * Real renders always pass props built from project.json by core/src/render-props.ts.
 */
export const DEFAULT_PROPS: ReelRenderProps = {
  projectId: 'empty',
  language: 'en',
  width: 1080,
  height: 1920,
  fps: 30,
  durationInFrames: 90,
  scenes: [
    {
      id: 'hello',
      type: 'title',
      duration: 3,
      overlays: [],
      props: { title: 'Open a project with "reels preview <project>"', animation: 'slide-up' },
    },
  ],
  timings: [{ id: 'hello', index: 0, from: 0, durationInFrames: 90, transitionOutFrames: 0 }],
  transitions: [null],
  background: { type: 'brand' },
  brand: {
    id: 'neutral',
    companyName: '',
    website: null,
    colors: { primary: '#6C5CE7', secondary: '#00B8D9', accent: '#00B8D9', background: '#0B0F19', surface: 'rgba(255,255,255,0.08)', text: '#FFFFFF', mutedText: 'rgba(255,255,255,0.72)' },
    logos: { primary: null, light: null, dark: null, icon: null },
    headingFont: { family: 'system-ui', src: null, weight: 800, fallback: 'Inter, "Segoe UI", Roboto, Arial, sans-serif' },
    bodyFont: { family: 'system-ui', src: null, weight: 500, fallback: 'Inter, "Segoe UI", Roboto, Arial, sans-serif' },
    uppercaseHeadings: false,
    letterSpacing: -0.01,
    cornerRadius: 28,
    energy: 'balanced',
    defaultTransition: 'slide',
    backgrounds: [],
    handles: [],
  },
  typography: { scale: 1 },
  energy: 'balanced',
  safeZone: { top: 0.14, bottom: 0.35, left: 0.06, right: 0.06 },
  captions: { enabled: false, burnIn: false, style: { fontSize: 54, color: '#FFFFFF', background: 'rgba(0,0,0,0.62)', position: 0.6, maxWidth: 0.82, uppercase: false, fontWeight: 700 }, cues: [] },
  audio: { music: null, voiceover: [], duck: [] },
  assets: {},
  media: {},
  timelines: {},
  globalOverlays: [],
  layoutProbe: false,
  onlyScene: null,
  cover: null,
};
