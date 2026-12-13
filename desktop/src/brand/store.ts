import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { z } from 'zod';
import { brandProfileSchema, type BrandProfile } from '../schemas/index.ts';
import { slugify, subdir } from '../deps/paths.ts';
import type { Asset } from '../assets/types.ts';

/**
 * Brand profiles are created and updated from plain-language requests ("remember this logo and
 * these colours as our company identity"). Claude fills this update; the user never edits files.
 */
export const brandUpdateSchema = z.object({
  companyName: z.string().trim().min(1).max(80),
  website: z.string().trim().max(200).optional(),
  /** Asset id of the logo (from add_media or analyze_website). */
  logo: z.string().optional(),
  colors: z
    .object({
      primary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      secondary: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      background: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    })
    .optional(),
  font: z.string().trim().max(60).optional(),
  tone: z.string().trim().max(400).optional(),
  language: z.enum(['pl', 'en', 'de']).optional(),
  callsToAction: z.array(z.string().trim().max(60)).max(5).optional(),
});
export type BrandUpdate = z.infer<typeof brandUpdateSchema>;

const root = () => subdir('brands');
const prefsFile = () => join(root(), 'default.json');

export interface StoredBrand {
  profile: BrandProfile;
  dir: string;
}

export function listBrands(): StoredBrand[] {
  return readdirSync(root(), { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(root(), d.name, 'brand.json')))
    .map((d) => loadBrand(d.name))
    .filter((b): b is StoredBrand => b !== null);
}

export function loadBrand(id: string): StoredBrand | null {
  const dir = join(root(), slugify(id));
  const file = join(dir, 'brand.json');
  if (!existsSync(file)) return null;
  const parsed = brandProfileSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  return parsed.success ? { profile: parsed.data, dir } : null;
}

export function defaultBrand(): StoredBrand | null {
  if (existsSync(prefsFile())) {
    const id = (JSON.parse(readFileSync(prefsFile(), 'utf8')) as { id?: string }).id;
    if (id) return loadBrand(id);
  }
  return null;
}

function darken(hex: string, amount: number): string {
  const n = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - amount));
  return `#${[n(1), n(3), n(5)].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** Creates or updates a brand profile and makes it the default. */
export function saveBrand(update: BrandUpdate, logoAsset: Asset | null): StoredBrand {
  const id = slugify(update.companyName);
  const dir = join(root(), id);
  mkdirSync(dir, { recursive: true });
  const existing = loadBrand(id)?.profile;
  let logoFile = existing?.logos.light ?? existing?.logos.primary;
  if (logoAsset) {
    logoFile = `logo${extname(logoAsset.file)}`;
    copyFileSync(logoAsset.file, join(dir, logoFile));
  }
  const primary = update.colors?.primary ?? existing?.colors.primary ?? '#2563EB';
  const doc = {
    schemaVersion: 1,
    id,
    companyName: update.companyName,
    ...(update.website ?? existing?.website ? { website: normalizeWebsite(update.website ?? existing!.website!) } : {}),
    logos: logoFile ? { light: logoFile, primary: logoFile } : {},
    colors: {
      primary,
      secondary: update.colors?.secondary ?? existing?.colors.secondary ?? darken(primary, 0.45),
      accent: update.colors?.accent ?? existing?.colors.accent ?? update.colors?.secondary ?? primary,
      background: update.colors?.background ?? existing?.colors.background ?? darken(primary, 0.86),
      text: '#FFFFFF',
    },
    typography: update.font ?? existing?.typography.heading?.family ? { heading: { family: update.font ?? existing!.typography.heading!.family, weight: 800 }, body: { family: update.font ?? existing!.typography.heading!.family, weight: 500 } } : {},
    tone: { description: update.tone ?? existing?.tone.description ?? '', do: [], dont: [] },
    defaultLanguage: update.language ?? existing?.defaultLanguage ?? 'pl',
    ctas: update.callsToAction ? { [update.language ?? existing?.defaultLanguage ?? 'pl']: update.callsToAction } : (existing?.ctas ?? {}),
  };
  const profile = brandProfileSchema.parse(doc);
  writeFileSync(join(dir, 'brand.json'), JSON.stringify(doc, null, 2) + '\n', 'utf8');
  writeFileSync(prefsFile(), JSON.stringify({ id }), 'utf8');
  return { profile, dir };
}

function normalizeWebsite(w: string): string {
  return /^https?:\/\//.test(w) ? w : `https://${w}`;
}

/** Palette from the user's photos when no brand is saved (keeps videos on-tone). */
export function autoBrand(name: string, palettes: string[][]): BrandProfile {
  const colors = palettes.flat();
  const saturation = (h: string) => {
    const r = parseInt(h.slice(1, 3), 16);
    const g = parseInt(h.slice(3, 5), 16);
    const b = parseInt(h.slice(5, 7), 16);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const light = (max + min) / 2 / 255;
    return max === 0 ? 0 : ((max - min) / max) * (1 - Math.abs(light - 0.55));
  };
  const sorted = [...new Set(colors.map((c) => c.toUpperCase()))].sort((a, b) => saturation(b) - saturation(a));
  const primary = sorted[0] && saturation(sorted[0]) > 0.15 ? sorted[0] : '#2563EB';
  const secondary = sorted.find((c) => c !== primary && saturation(c) > 0.1) ?? darken(primary, 0.4);
  return brandProfileSchema.parse({
    id: 'auto',
    companyName: name,
    colors: { primary, secondary, accent: primary, background: darken(primary, 0.88), text: '#FFFFFF' },
    backgrounds: [
      { type: 'mesh', colors: [darken(primary, 0.88), primary, secondary] },
      { type: 'gradient', colors: [darken(primary, 0.9), darken(secondary, 0.6)], angle: 165, animate: 14 },
    ],
  });
}
