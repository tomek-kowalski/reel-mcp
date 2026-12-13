import { z } from 'zod';
import { assetRefSchema, colorSchema, idSchema, languageCodeSchema, localizedTextSchema } from './common.ts';
import { platformIdSchema, safeZoneSchema } from './platform.ts';
import { recordingSchema } from './recording.ts';
import { backgroundSchema, sceneSchema, transitionSchema } from './scenes.ts';

export const CURRENT_SCHEMA_VERSION = 1 as const;

export const assetEntrySchema = z.object({
  path: assetRefSchema,
  type: z.enum(['image', 'svg', 'video', 'audio', 'font', 'recording', 'timeline']).optional(),
  /** Licence or origin of the asset (required for music and stock media). */
  license: z.string().optional(),
  source: z.string().optional(),
});

export const captionCueSchema = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  text: z.string().min(1),
});
export type CaptionCue = z.infer<typeof captionCueSchema>;

export const captionStyleSchema = z.object({
  fontSize: z.number().min(24).max(120).default(54),
  color: colorSchema.default('#FFFFFF'),
  background: colorSchema.default('rgba(0,0,0,0.62)'),
  highlightColor: colorSchema.optional(),
  /** Vertical center of the caption block as a fraction of the height. */
  position: z.number().min(0.1).max(0.9).default(0.6),
  maxWidth: z.number().min(0.4).max(1).default(0.82),
  uppercase: z.boolean().default(false),
  fontWeight: z.number().int().min(300).max(900).default(700),
});

export const captionsSchema = z.object({
  enabled: z.boolean().default(true),
  /** Burn captions into the video (in addition to the SRT file). */
  burnIn: z.boolean().default(true),
  style: captionStyleSchema.prefault({}),
  /** Cues per language. */
  cues: z.record(languageCodeSchema, z.array(captionCueSchema)).default({}),
  /** Build cues from voice-over segments when no cues are given. */
  fromVoiceover: z.boolean().default(true),
});

export const voiceoverSegmentSchema = z.object({
  start: z.number().min(0),
  text: z.string().min(1),
  /** Supplied recording for this segment; otherwise a TTS provider must create it. */
  file: assetRefSchema.optional(),
  /** Filled in by the engine after measuring the audio file. */
  duration: z.number().positive().optional(),
});

export const voiceoverSchema = z.object({
  /** One supplied narration file per language... */
  file: assetRefSchema.optional(),
  /** ...or timed segments (optionally synthesized by a configured TTS provider). */
  segments: z.array(voiceoverSegmentSchema).default([]),
  volume: z.number().min(0).max(2).default(1),
  /** Gain in dB computed by `reels audio analyze` to reach the loudness target. */
  gainDb: z.number().min(-30).max(30).optional(),
});

export const musicSchema = z.object({
  source: assetRefSchema,
  /** Required: how the track may be used (e.g. "CC-BY 4.0 Artist - URL", "licensed via ..."). */
  license: z.string().min(3),
  volume: z.number().min(0).max(1).default(0.5),
  startFrom: z.number().min(0).default(0),
  fadeIn: z.number().min(0).max(10).default(0.8),
  fadeOut: z.number().min(0).max(10).default(1.2),
  loop: z.boolean().default(true),
  ducking: z
    .object({ enabled: z.boolean().default(true), volume: z.number().min(0).max(1).default(0.18), rampSeconds: z.number().min(0).max(2).default(0.3) })
    .prefault({}),
  gainDb: z.number().min(-30).max(30).optional(),
});

export const audioSchema = z.object({
  music: musicSchema.optional(),
  /** Voice-over per language. */
  voiceover: z.record(languageCodeSchema, voiceoverSchema).default({}),
  /** Integrated loudness target used by normalization. */
  targetLufs: z.number().min(-30).max(-8).default(-14),
});

export const typographySchema = z.object({
  headingFont: z.string().optional(),
  bodyFont: z.string().optional(),
  /** Multiplier for all font sizes. */
  scale: z.number().min(0.6).max(1.6).default(1),
  uppercaseHeadings: z.boolean().optional(),
  headingWeight: z.number().int().min(300).max(900).optional(),
});

export const outputSchema = z.object({
  quality: z.enum(['draft', 'standard', 'high']).default('high'),
  crf: z.number().int().min(0).max(51).optional(),
  x264Preset: z.enum(['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow', 'slower', 'veryslow']).optional(),
  audioBitrate: z.string().regex(/^\d+k$/).default('192k'),
  /** Base file name without extension; language variants get "-<lang>". */
  fileName: z.string().regex(/^[A-Za-z0-9._-]+$/).default('reel'),
  cover: z
    .object({
      /** Seconds into the video used for the cover, or a dedicated cover scene. */
      at: z.number().min(0).optional(),
      title: localizedTextSchema.optional(),
      background: backgroundSchema.optional(),
    })
    .prefault({}),
});

export const socialCopySchema = z.object({
  caption: z.string().min(1),
  hashtags: z.array(z.string().regex(/^#?[\p{L}\p{N}_]+$/u)).default([]),
});

export const projectMetaSchema = z.object({
  title: z.string().optional(),
  objective: z.string().optional(),
  audience: z.string().optional(),
  /** Material the content is based on (URLs, files). Used to audit claims. */
  sources: z.array(z.string()).default([]),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export const videoConfigSchema = z.object({
  $schema: z.string().optional(),
  schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
  id: idSchema,
  meta: projectMetaSchema.prefault({}),
  /** Default language (used when no variant is requested). */
  language: languageCodeSchema,
  /** All language variants to produce; defaults to [language]. */
  languages: z.array(languageCodeSchema).optional(),
  platforms: z.array(platformIdSchema).min(1).default(['instagram', 'facebook']),
  format: z
    .object({
      width: z.number().int().min(240).max(4096).default(1080),
      height: z.number().int().min(240).max(4096).default(1920),
      fps: z.number().int().min(12).max(60).default(30),
    })
    .prefault({}),
  brandProfile: z.string().optional(),
  assets: z.record(z.string(), assetEntrySchema).default({}),
  recordings: z.array(recordingSchema).default([]),
  background: backgroundSchema.default({ type: 'brand' }),
  /** Default transition between scenes (scene.transition overrides). */
  transition: transitionSchema.optional(),
  typography: typographySchema.prefault({}),
  /** Animation energy, affects default spring stiffness and stagger timing. */
  energy: z.enum(['calm', 'balanced', 'dynamic']).optional(),
  scenes: z.array(sceneSchema).min(1),
  audio: audioSchema.prefault({}),
  captions: captionsSchema.prefault({}),
  /** Overrides the platform safe zone (fractions of the frame). */
  safeZone: safeZoneSchema.optional(),
  output: outputSchema.prefault({}),
  social: z
    .record(languageCodeSchema, z.object({ instagram: socialCopySchema.optional(), facebook: socialCopySchema.optional() }))
    .default({}),
});
export type VideoConfig = z.infer<typeof videoConfigSchema>;
export type VideoConfigInput = z.input<typeof videoConfigSchema>;
