import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { brandProfileSchema, type BrandProfile, type BrandProfileInput } from '../../schemas/src/index.ts';
import { enginePath, reelsHome } from './paths.ts';
import { Report, ReelsError } from './report.ts';

/**
 * Brand profiles live in directories named after the profile id, each with brand.json and
 * its assets. Lookup order: project (<cwd>/.reels/brands), user (~/.reels/brands), then the
 * examples bundled with the plugin (read-only).
 */
export type BrandScope = 'project' | 'user' | 'bundled';

export interface BrandLocation {
  id: string;
  scope: BrandScope;
  dir: string;
  file: string;
}

export function brandRoots(cwd: string = process.cwd(), env: NodeJS.ProcessEnv = process.env): Array<{ scope: BrandScope; dir: string }> {
  return [
    { scope: 'project', dir: join(cwd, '.reels', 'brands') },
    { scope: 'user', dir: join(reelsHome(env), 'brands') },
    { scope: 'bundled', dir: enginePath('brands') },
  ];
}

export function listBrands(cwd?: string, env?: NodeJS.ProcessEnv): BrandLocation[] {
  const seen = new Set<string>();
  const out: BrandLocation[] = [];
  for (const root of brandRoots(cwd, env)) {
    if (!existsSync(root.dir)) continue;
    for (const entry of readdirSync(root.dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const file = join(root.dir, entry.name, 'brand.json');
      if (!existsSync(file) || seen.has(entry.name)) continue;
      seen.add(entry.name);
      out.push({ id: entry.name, scope: root.scope, dir: join(root.dir, entry.name), file });
    }
  }
  return out;
}

export function findBrand(id: string, cwd?: string, env?: NodeJS.ProcessEnv): BrandLocation | null {
  return listBrands(cwd, env).find((b) => b.id === id) ?? null;
}

export function loadBrand(id: string, cwd?: string, env?: NodeJS.ProcessEnv): { profile: BrandProfile; location: BrandLocation } {
  const location = findBrand(id, cwd, env);
  if (!location) {
    const available = listBrands(cwd, env).map((b) => b.id);
    throw new ReelsError('brand.not-found', `Brand profile "${id}" not found`, `Available: ${available.join(', ') || 'none'}. Create one with "reels brand create".`);
  }
  return { profile: parseBrandFile(location.file), location };
}

export function parseBrandFile(file: string): BrandProfile {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new ReelsError('brand.invalid-json', `Cannot read ${file}: ${(e as Error).message}`);
  }
  const parsed = brandProfileSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ReelsError('brand.invalid', `Invalid brand profile ${file}:\n${parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`);
  }
  return parsed.data;
}

export function saveBrand(profile: BrandProfileInput | Record<string, unknown>, scope: Exclude<BrandScope, 'bundled'>, cwd: string = process.cwd(), env?: NodeJS.ProcessEnv): BrandLocation {
  const parsed = brandProfileSchema.parse(profile);
  const root = brandRoots(cwd, env).find((r) => r.scope === scope)!;
  const dir = join(root.dir, parsed.id);
  const file = join(dir, 'brand.json');
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(profile, null, 2) + '\n', 'utf8');
  return { id: parsed.id, scope, dir, file };
}

/** Validates a profile, including that its referenced files exist. */
export function validateBrand(location: BrandLocation): Report {
  const report = new Report();
  let profile: BrandProfile;
  try {
    profile = parseBrandFile(location.file);
  } catch (e) {
    report.error('brand.invalid', (e as Error).message);
    return report;
  }
  const refs: Array<[string, string | undefined]> = [
    ['logos.primary', profile.logos.primary],
    ['logos.light', profile.logos.light],
    ['logos.dark', profile.logos.dark],
    ['logos.icon', profile.logos.icon],
    ['typography.heading.src', profile.typography.heading?.src],
    ['typography.body.src', profile.typography.body?.src],
    ...Object.entries(profile.assets).map(([k, v]) => [`assets.${k}`, v] as [string, string]),
  ];
  for (const [path, ref] of refs) {
    if (!ref || ref.startsWith('https://')) continue;
    if (!existsSync(join(location.dir, ref))) report.error('brand.asset-missing', `File not found: ${ref}`, path);
  }
  if (!profile.logos.primary && !profile.logos.light) report.warn('brand.no-logo', 'The profile has no logo; logo scenes will show the company name instead');
  if (Object.keys(profile.ctas).length === 0) report.recommend('brand.no-cta', 'Add calls to action per language (ctas)');
  report.check({ id: 'brand.schema', label: 'Brand profile schema', status: 'passed' });
  return report;
}

/** Selected default brand (per project dir first, then user). */
export function selectedBrand(cwd: string = process.cwd(), env?: NodeJS.ProcessEnv): string | null {
  for (const file of [join(cwd, '.reels', 'config.json'), join(reelsHome(env), 'config.json')]) {
    if (!existsSync(file)) continue;
    try {
      const cfg = JSON.parse(readFileSync(file, 'utf8')) as { brand?: string };
      if (cfg.brand) return cfg.brand;
    } catch {
      // ignore unreadable preferences
    }
  }
  return null;
}

export function selectBrand(id: string, scope: 'project' | 'user', cwd: string = process.cwd(), env?: NodeJS.ProcessEnv): string {
  if (!findBrand(id, cwd, env)) throw new ReelsError('brand.not-found', `Brand profile "${id}" not found`);
  const file = scope === 'project' ? join(cwd, '.reels', 'config.json') : join(reelsHome(env), 'config.json');
  let cfg: Record<string, unknown> = {};
  if (existsSync(file)) {
    try {
      cfg = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    } catch {
      cfg = {};
    }
  }
  cfg.brand = id;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
  return file;
}

/** Sets a value by dotted path (e.g. "colors.primary") and re-validates. */
export function editBrand(id: string, path: string, value: unknown, cwd?: string, env?: NodeJS.ProcessEnv): BrandLocation {
  const location = findBrand(id, cwd, env);
  if (!location) throw new ReelsError('brand.not-found', `Brand profile "${id}" not found`);
  if (location.scope === 'bundled') {
    throw new ReelsError('brand.read-only', `"${id}" is a bundled example and read-only`, `Copy it first: reels brand copy ${id} --scope user`);
  }
  const raw = JSON.parse(readFileSync(location.file, 'utf8')) as Record<string, unknown>;
  setByPath(raw, path, value);
  brandProfileSchema.parse(raw);
  writeFileSync(location.file, JSON.stringify(raw, null, 2) + '\n', 'utf8');
  return location;
}

export function setByPath(obj: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split('.');
  let cur: Record<string, unknown> = obj;
  for (const p of parts.slice(0, -1)) {
    if (typeof cur[p] !== 'object' || cur[p] === null) cur[p] = {};
    cur = cur[p] as Record<string, unknown>;
  }
  const last = parts[parts.length - 1]!;
  if (value === undefined) delete cur[last];
  else cur[last] = value;
}
