import { z } from 'zod';

/** Languages with full support (texts, captions, social copy, layout rules). */
export const SUPPORTED_LANGUAGES = ['pl', 'en', 'de'] as const;

/**
 * Any BCP-47-like language tag is accepted (e.g. "fr", "pt-BR"); pl/en/de are the
 * languages with tuned layout rules. Unknown languages fall back to English rules.
 */
export const languageCodeSchema = z
  .string()
  .regex(/^[a-z]{2,3}(-[A-Z]{2})?$/, 'Expected a language code such as "pl", "en" or "de"');
export type LanguageCode = z.infer<typeof languageCodeSchema>;

export const idSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9][a-z0-9-_]*$/, 'Use lowercase letters, digits, "-" and "_"');

/** Text that is either the same in every language or given per language. */
export const localizedTextSchema = z.union([
  z.string(),
  z.record(languageCodeSchema, z.string()).refine((v) => Object.keys(v).length > 0, 'At least one language is required'),
]);
export type LocalizedText = z.infer<typeof localizedTextSchema>;

export const colorSchema = z
  .string()
  .regex(
    /^(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|transparent|white|black)$/,
    'Expected a CSS color (#hex, rgb(), rgba(), hsl(), hsla())',
  );

/**
 * Reference to a media file: either a key of the project's `assets` map or a path
 * relative to the project directory (e.g. "assets/logo.svg", "recordings/demo.mp4").
 * Absolute paths, URLs with a scheme other than https and "..", are rejected so that
 * projects stay portable.
 */
export const assetRefSchema = z
  .string()
  .min(1)
  .refine((v) => !v.includes('..'), 'Asset paths must not contain ".."')
  .refine((v) => !/^[a-zA-Z]:[\\/]/.test(v) && !v.startsWith('/') && !v.startsWith('\\'), 'Use project-relative paths')
  .refine((v) => !/^[a-z]+:\/\//i.test(v) || v.startsWith('https://'), 'Only https:// URLs are allowed');
export type AssetRef = z.infer<typeof assetRefSchema>;

export const positionSchema = z.enum([
  'top-left',
  'top',
  'top-right',
  'left',
  'center',
  'right',
  'bottom-left',
  'bottom',
  'bottom-right',
]);
export type Position = z.infer<typeof positionSchema>;
