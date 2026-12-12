import { z } from 'zod';
import { assetRefSchema, colorSchema, idSchema, languageCodeSchema } from './common.ts';
import { backgroundSchema } from './scenes.ts';

export const BRAND_SCHEMA_VERSION = 1 as const;

export const fontSchema = z.object({
  /** CSS font-family name. */
  family: z.string().min(1),
  /** Font file relative to the brand directory, or an https:// URL. Omit for system fonts. */
  src: z.string().optional(),
  weight: z.number().int().min(100).max(900).default(700),
  /** Fallback stack used when the font cannot be loaded. */
  fallback: z.string().default('Inter, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'),
});
export type BrandFont = z.infer<typeof fontSchema>;

export const brandProfileSchema = z.object({
  $schema: z.string().optional(),
  schemaVersion: z.literal(BRAND_SCHEMA_VERSION).default(BRAND_SCHEMA_VERSION),
  id: idSchema,
  companyName: z.string().min(1),
  website: z.string().url().optional(),
  logos: z
    .object({
      /** Full-colour logo for light backgrounds. */
      primary: assetRefSchema.optional(),
      /** Logo for dark backgrounds. */
      light: assetRefSchema.optional(),
      dark: assetRefSchema.optional(),
      icon: assetRefSchema.optional(),
    })
    .default({}),
  colors: z.object({
    primary: colorSchema,
    secondary: colorSchema,
    accent: colorSchema.optional(),
    background: colorSchema.default('#0B0F19'),
    surface: colorSchema.optional(),
    text: colorSchema.default('#FFFFFF'),
    mutedText: colorSchema.optional(),
  }),
  typography: z
    .object({
      heading: fontSchema.optional(),
      body: fontSchema.optional(),
      uppercaseHeadings: z.boolean().default(false),
      letterSpacing: z.number().min(-0.1).max(0.3).default(-0.01),
    })
    .prefault({}),
  backgrounds: z.array(backgroundSchema).default([]),
  animation: z
    .object({
      energy: z.enum(['calm', 'balanced', 'dynamic']).default('balanced'),
      defaultTransition: z.enum(['none', 'fade', 'slide', 'wipe', 'flip', 'zoom', 'clock-wipe']).default('slide'),
      cornerRadius: z.number().min(0).max(80).default(28),
    })
    .prefault({}),
  tone: z
    .object({
      description: z.string().default(''),
      do: z.array(z.string()).default([]),
      dont: z.array(z.string()).default([]),
    })
    .prefault({}),
  defaultLanguage: languageCodeSchema.default('en'),
  /** Calls to action per language. */
  ctas: z.record(languageCodeSchema, z.array(z.string()).min(1)).default({}),
  social: z
    .object({
      instagram: z.string().optional(),
      facebook: z.string().optional(),
      tiktok: z.string().optional(),
      linkedin: z.string().optional(),
      youtube: z.string().optional(),
    })
    .default({}),
  hashtags: z.record(languageCodeSchema, z.array(z.string())).default({}),
  intro: z.object({ enabled: z.boolean().default(false), style: z.enum(['logo-reveal', 'title']).default('logo-reveal'), duration: z.number().min(0.5).max(5).default(1.5) }).prefault({}),
  outro: z.object({ enabled: z.boolean().default(true), showHandles: z.boolean().default(true), showWebsite: z.boolean().default(true), duration: z.number().min(0.5).max(6).default(2.5) }).prefault({}),
  /** Named reusable assets (relative to the brand directory). */
  assets: z.record(z.string(), assetRefSchema).default({}),
  /** Facts that may be used in copy, each with its source. Nothing else may be claimed. */
  facts: z.array(z.object({ text: z.string(), source: z.string() })).default([]),
});
export type BrandProfile = z.infer<typeof brandProfileSchema>;
export type BrandProfileInput = z.input<typeof brandProfileSchema>;
