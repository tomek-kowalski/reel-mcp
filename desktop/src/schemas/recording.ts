import { z } from 'zod';
import { idSchema } from './common.ts';

const selectorOrPoint = z.union([
  z.object({ selector: z.string().min(1) }),
  /** Viewport coordinates in CSS pixels. */
  z.object({ x: z.number(), y: z.number() }),
]);

const readinessSchema = z.object({
  /** Wait for document.fonts.ready. */
  fonts: z.boolean().default(true),
  /** Wait until no network request has been in flight for `idleMs`. */
  network: z.boolean().default(true),
  idleMs: z.number().int().min(100).max(10_000).default(500),
  /** Wait until all <img> elements finished loading. */
  images: z.boolean().default(true),
  /** CSS selector that must be visible. */
  selector: z.string().optional(),
  /** JS expression evaluated in the page that must become truthy, e.g. "window.__APP_READY__ === true". */
  expression: z.string().optional(),
  /**
   * Wait for a WebGL canvas (Three.js, React Three Fiber, Babylon...) to initialize and its
   * pixels to stop changing for `stableFrames` consecutive samples.
   */
  webgl: z
    .union([
      z.boolean(),
      z.object({
        selector: z.string().default('canvas'),
        stableFrames: z.number().int().min(2).max(30).default(4),
        sampleIntervalMs: z.number().int().min(16).max(2000).default(150),
      }),
    ])
    .default(false),
  /** Wait until the page DOM stops mutating for this many ms (0 disables). */
  domQuietMs: z.number().int().min(0).max(10_000).default(300),
  timeoutMs: z.number().int().min(1000).max(180_000).default(45_000),
});
export type Readiness = z.infer<typeof readinessSchema>;

const timing = {
  /** Pause after the action, in ms; used for pacing the recording. */
  pauseAfter: z.number().int().min(0).max(20_000).default(400),
  /** Optional label written to the timeline (useful for captions and zooms). */
  label: z.string().optional(),
};

export const recordingActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('goto'), url: z.string().min(1), ...timing }),
  z.object({ action: z.literal('wait'), ms: z.number().int().min(0).max(30_000), ...timing }),
  z.object({ action: z.literal('waitForSelector'), selector: z.string(), state: z.enum(['visible', 'attached', 'hidden']).default('visible'), ...timing }),
  z.object({ action: z.literal('waitForExpression'), expression: z.string(), ...timing }),
  z.object({ action: z.literal('waitForReady'), ...timing }),
  z.object({ action: z.literal('click'), target: selectorOrPoint, button: z.enum(['left', 'right']).default('left'), allowRisky: z.boolean().default(false), ...timing }),
  z.object({ action: z.literal('hover'), target: selectorOrPoint, ...timing }),
  z.object({ action: z.literal('move'), target: selectorOrPoint, durationMs: z.number().int().min(0).max(10_000).default(700), ...timing }),
  z.object({ action: z.literal('fill'), selector: z.string(), value: z.string(), typeDelayMs: z.number().int().min(0).max(500).default(60), ...timing }),
  z.object({ action: z.literal('select'), selector: z.string(), value: z.string(), ...timing }),
  z.object({ action: z.literal('check'), selector: z.string(), checked: z.boolean().default(true), ...timing }),
  z.object({ action: z.literal('press'), key: z.string(), ...timing }),
  z.object({
    action: z.literal('scroll'),
    /** Pixels to scroll by, or a selector to scroll into view. */
    by: z.number().optional(),
    to: z.string().optional(),
    durationMs: z.number().int().min(0).max(20_000).default(1200),
    ...timing,
  }),
  z.object({
    action: z.literal('drag'),
    from: selectorOrPoint,
    /** Absolute target, or a relative offset from the start point. */
    to: z.union([selectorOrPoint, z.object({ dx: z.number(), dy: z.number() })]),
    durationMs: z.number().int().min(50).max(20_000).default(1200),
    ...timing,
  }),
  z.object({
    /** Rotate a 3D view by dragging horizontally across a canvas (orbit controls). */
    action: z.literal('orbit'),
    selector: z.string().default('canvas'),
    degrees: z.number().default(90),
    /** Pixels of drag per degree; depends on the app's orbit sensitivity. */
    pixelsPerDegree: z.number().positive().default(2.5),
    vertical: z.number().default(0),
    durationMs: z.number().int().min(100).max(20_000).default(1800),
    ...timing,
  }),
  z.object({ action: z.literal('wheel'), selector: z.string().default('canvas'), deltaY: z.number(), steps: z.number().int().min(1).max(60).default(10), ...timing }),
  z.object({ action: z.literal('screenshot'), name: idSchema, fullPage: z.boolean().default(false), ...timing }),
]);
export type RecordingAction = z.infer<typeof recordingActionSchema>;

export const recordingSafetySchema = z.object({
  /** Abort POST/PUT/PATCH/DELETE requests not matched by allowRequests. */
  blockMutatingRequests: z.boolean().default(true),
  /** Regular expressions (strings) for request URLs that may use mutating methods. */
  allowRequests: z.array(z.string()).default([]),
  /** Extra regular expressions for URLs that must never be requested. */
  denyUrls: z.array(z.string()).default([]),
  /** Refuse clicks on elements whose text or label looks like checkout, payment, publishing or deletion. */
  guardRiskyClicks: z.boolean().default(true),
});

export const recordingSchema = z.object({
  id: idSchema,
  url: z.string().min(1),
  viewport: z.object({ width: z.number().int().min(240).max(3840), height: z.number().int().min(240).max(3840) }).default({ width: 430, height: 932 }),
  /** Playwright device name, e.g. "iPhone 15 Pro" or "Pixel 7". Overrides viewport/userAgent. */
  device: z.string().optional(),
  deviceScaleFactor: z.number().min(1).max(4).default(2),
  colorScheme: z.enum(['light', 'dark', 'no-preference']).default('light'),
  locale: z.string().optional(),
  readiness: readinessSchema.prefault({}),
  actions: z.array(recordingActionSchema).default([]),
  /** Hard cap of the recording length in seconds. */
  maxDuration: z.number().min(1).max(180).default(60),
  /**
   * screencast: Chrome DevTools screencast, high-quality JPEG frames at viewport size (default).
   * video: Playwright recordVideo (VP8 at about 1 Mbit/s; lower quality, kept as a fallback).
   */
  capture: z.enum(['screencast', 'video']).default('screencast'),
  /** Render an on-page cursor so pointer movement is visible in the video. */
  showCursor: z.boolean().default(true),
  safety: recordingSafetySchema.prefault({}),
  /** Hide elements (cookie banners, chat widgets) via CSS selectors before recording. */
  hideSelectors: z.array(z.string()).default([]),
  /** Use an installed browser channel ("chrome", "msedge") instead of Playwright's Chromium. */
  channel: z.string().optional(),
  /** Additional Chromium flags (for example to force a GPU backend). */
  browserArgs: z.array(z.string()).default([]),
});
export type RecordingConfig = z.infer<typeof recordingSchema>;
export type RecordingConfigInput = z.input<typeof recordingSchema>;
