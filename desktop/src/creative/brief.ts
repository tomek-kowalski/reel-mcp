import { z } from 'zod';

/**
 * The creative brief Claude writes from the user's plain-language request. It is the only
 * input the planner needs; the user never sees it. Texts must come from the user's request,
 * the supplied materials or the analysed website — never invented facts.
 */
export const BRIEF_VERSION = 1 as const;

const shortText = (max: number) => z.string().trim().min(1).max(max);

export const clipSchema = z.object({
  id: z.string(),
  /** Seconds in the source clip. Omit to let the editor pick the best fragment. */
  start: z.number().min(0).optional(),
  end: z.number().min(0).optional(),
  /** true = keep the original sound (music is lowered), false = mute, omit = automatic. */
  keepAudio: z.boolean().optional(),
  speed: z.number().min(0.5).max(2).optional(),
  /** cover = fill the frame (crops the sides of horizontal video), blur/fit/brand = show the whole frame, pan = glide across, pip = framed window. */
  framing: z.enum(['auto', 'cover', 'blur', 'brand', 'fit', 'pan', 'pip']).optional(),
  caption: z.string().trim().max(70).optional(),
  /** How many fragments to use from this clip ("use more of the second video" → 2–3). */
  fragments: z.number().int().min(1).max(4).optional(),
});
export type ClipSpec = z.infer<typeof clipSchema>;

export const briefSchema = z.object({
  /** The user's original request, verbatim (used for language detection and the log). */
  instruction: z.string().min(1).max(4000),
  /** Language of the video and descriptions. Omit to detect it from the instruction. */
  language: z.enum(['pl', 'en', 'de']).optional(),
  /** Short name for files and folders, e.g. "Nowe meble 2026". */
  title: shortText(60),
  /** What is being promoted, in a few words. */
  subject: shortText(120),
  /** Opening line shown in the first seconds (max ~8 words). */
  headline: shortText(90),
  subheadline: z.string().trim().max(140).optional(),
  /** Up to 5 short selling points taken from the user's material. */
  keyPoints: z.array(shortText(70)).max(5).default([]),
  /** Call to action, e.g. "Zamów online" / "Visit our showroom". */
  callToAction: shortText(60),
  /** Website or handle shown at the end (optional). */
  website: z.string().trim().max(80).optional(),
  /** Asset ids (from add_media / analyze_website) in the order they should appear. */
  photos: z.array(z.string()).default([]),
  /**
   * The user's video clips, in order. Either an asset id (fully automatic editing) or an object to
   * steer the edit: which part to use (start/end in seconds of the source), whether to keep the
   * original sound, speed, framing and an optional caption.
   */
  clips: z.array(z.union([z.string(), clipSchema])).max(12).default([]),
  /** Logo asset id; when omitted the saved brand logo is used if there is one. */
  logo: z.string().optional(),
  /** Website recording asset id (from analyze_website). */
  websiteRecording: z.string().optional(),
  style: z.enum(['calm', 'balanced', 'dynamic']).default('balanced'),
  /** Desired length in seconds; omit to let the planner decide (15–30 s). */
  targetSeconds: z.number().min(6).max(90).optional(),
  /** Built-in music mood, "none", or an asset id of the user's own licensed track. */
  music: z.string().default('upbeat'),
  /** Narration text read by the computer's built-in voice (optional). */
  narration: z.string().max(600).optional(),
  /** Show subtitles burned into the video. */
  subtitles: z.boolean().default(true),
  facebookDescription: z.string().trim().min(1).max(2000),
  instagramDescription: z.string().trim().min(1).max(2000),
  hashtags: z.array(z.string().trim().regex(/^#?[\p{L}\p{N}_]+$/u)).max(30).default([]),
  /** Saved brand profile to use; defaults to the most recently saved one. */
  brand: z.string().optional(),
});
export type Brief = z.infer<typeof briefSchema>;
export type BriefInput = z.input<typeof briefSchema>;

/**
 * Partial brief for revisions ("make it shorter", "German version", …). Defaults are removed so a
 * change never resets fields the user did not mention (e.g. the photos).
 */
export const briefPatchSchema = z.object(
  Object.fromEntries(
    Object.entries(briefSchema.shape).map(([k, s]) => [k, (s instanceof z.ZodDefault ? (s.removeDefault() as z.ZodType) : (s as z.ZodType)).optional()]),
  ) as { [K in keyof typeof briefSchema.shape]: z.ZodOptional<z.ZodType<z.output<(typeof briefSchema.shape)[K]>>> },
);
export type BriefPatch = z.infer<typeof briefPatchSchema>;

export const MUSIC_MOODS = ['calm', 'upbeat', 'elegant'] as const;
