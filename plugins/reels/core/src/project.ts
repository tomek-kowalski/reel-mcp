import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { z } from 'zod';
import { migrateToLatest, videoConfigSchema, type VideoConfig, type VideoConfigInput } from '../../schemas/src/index.ts';
import { ReelsError } from './report.ts';

export const PROJECT_DIRS = ['assets', 'recordings', 'compositions', 'previews', 'output', 'history'] as const;

export interface LoadedProject {
  dir: string;
  config: VideoConfig;
  /** project.json as stored (after migration), keeping only what the user wrote. */
  raw: Record<string, unknown>;
  migrated: string[];
}

export function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((i) => {
    const path = i.path.map((p) => (typeof p === 'number' ? `[${p}]` : `.${String(p)}`)).join('').replace(/^\./, '');
    return `${path || '(root)'}: ${i.message}`;
  });
}

export function readProjectRaw(dir: string): unknown {
  const file = join(dir, 'project.json');
  if (!existsSync(file)) {
    throw new ReelsError('project.not-found', `No project.json in ${dir}`, 'Create a project with "reels init <id>" or pass the project directory.');
  }
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new ReelsError('project.invalid-json', `project.json is not valid JSON: ${(e as Error).message}`);
  }
}

export function parseProject(raw: unknown): { config: VideoConfig; doc: Record<string, unknown>; migrated: string[] } {
  const { doc, applied } = migrateToLatest(raw);
  const parsed = videoConfigSchema.safeParse(doc);
  if (!parsed.success) {
    throw new ReelsError('project.invalid', `project.json is invalid:\n${formatZodIssues(parsed.error).map((l) => `  - ${l}`).join('\n')}`);
  }
  return { config: parsed.data, doc, migrated: applied };
}

export function loadProject(dir: string): LoadedProject {
  const { config, doc, migrated } = parseProject(readProjectRaw(dir));
  return { dir, config, raw: doc, migrated };
}

/** Saves project.json after validating it, keeping the previous version in history/. */
export function saveProject(dir: string, doc: VideoConfigInput | Record<string, unknown>, reason = 'update'): string | null {
  const parsed = videoConfigSchema.safeParse(doc);
  if (!parsed.success) {
    throw new ReelsError('project.invalid', `Refusing to save an invalid project:\n${formatZodIssues(parsed.error).map((l) => `  - ${l}`).join('\n')}`);
  }
  const file = join(dir, 'project.json');
  let backup: string | null = null;
  if (existsSync(file)) {
    mkdirSync(join(dir, 'history'), { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    backup = join(dir, 'history', `project.${stamp}.${reason.replace(/[^a-z0-9-]/gi, '-').slice(0, 40)}.json`);
    copyFileSync(file, backup);
  }
  const out = { ...(doc as Record<string, unknown>) };
  const meta = { ...((out.meta as Record<string, unknown> | undefined) ?? {}) };
  meta.updatedAt = new Date().toISOString();
  out.meta = meta;
  writeFileSync(file, JSON.stringify(out, null, 2) + '\n', 'utf8');
  return backup;
}

export function ensureProjectDirs(dir: string): void {
  for (const d of PROJECT_DIRS) mkdirSync(join(dir, d), { recursive: true });
}

export function listHistory(dir: string): string[] {
  const h = join(dir, 'history');
  if (!existsSync(h)) return [];
  return readdirSync(h).filter((f) => f.startsWith('project.')).sort();
}

export function outputFileNames(config: VideoConfig, language: string, multiVariant: boolean) {
  const suffix = multiVariant ? `-${language}` : '';
  const base = config.output.fileName;
  return {
    video: `${base}${suffix}.mp4`,
    cover: `cover${suffix}.png`,
    srt: `subtitles${suffix}.srt`,
    instagram: `instagram${suffix}.txt`,
    facebook: `facebook${suffix}.txt`,
  };
}
