import { z } from 'zod';

/** Fractions (0..1) of the frame height/width that platform UI may cover. */
export const safeZoneSchema = z.object({
  top: z.number().min(0).max(0.5),
  bottom: z.number().min(0).max(0.6),
  left: z.number().min(0).max(0.3),
  right: z.number().min(0).max(0.3),
});
export type SafeZone = z.infer<typeof safeZoneSchema>;

export const platformProfileSchema = z.object({
  id: z.string(),
  label: z.string(),
  /** When the values were last checked against public sources. */
  verifiedAt: z.string(),
  sources: z.array(z.string()),
  notes: z.array(z.string()).default([]),
  format: z.object({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    aspectRatio: z.string(),
    fps: z.object({ recommended: z.number(), min: z.number(), max: z.number() }),
  }),
  durationSeconds: z.object({
    min: z.number().positive(),
    /** Above this a warning is reported; not a platform guarantee. */
    recommendedMax: z.number().positive(),
    /** Hard limit; null when no reliable published limit is known. */
    max: z.number().positive().nullable(),
  }),
  encoding: z.object({
    container: z.literal('mp4'),
    videoCodec: z.literal('h264'),
    audioCodec: z.literal('aac'),
    pixelFormat: z.literal('yuv420p'),
    audioSampleRate: z.number().int(),
    maxFileSizeBytes: z.number().int().positive(),
    recommendedMaxBitrateKbps: z.number().int().positive(),
  }),
  /** Recommended UI-free area. Treat as guidance, not a guarantee. */
  safeZone: safeZoneSchema,
  captions: z.object({
    /** Bottom edge of captions, as a fraction of height from the top. */
    maxBottom: z.number().min(0).max(1),
    minFontSizePx: z.number().positive(),
  }),
  text: z.object({ minFontSizePx: z.number().positive() }),
  cover: z.object({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    /** Centered crop used by profile grids (width/height of the visible area). */
    gridCropAspect: z.number().positive(),
  }),
  social: z.object({
    captionMaxChars: z.number().int().positive(),
    maxHashtags: z.number().int().nonnegative(),
  }),
});
export type PlatformProfile = z.infer<typeof platformProfileSchema>;

export const platformIdSchema = z.enum(['instagram', 'facebook']);
export type PlatformId = z.infer<typeof platformIdSchema>;
