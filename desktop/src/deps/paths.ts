import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Application root: the extension folder (dist/server/index.js → two levels up) or the
 * repository root during development (src/deps/paths.ts → two levels up). Read-only.
 */
export const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

function ensure(dir: string): string {
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Internal, writable working data (browser, jobs, logs, brand profiles). Never shown to users. */
export function dataDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.CLAUDE_REELS_DATA) return ensure(resolve(env.CLAUDE_REELS_DATA));
  if (process.platform === 'win32' && env.LOCALAPPDATA) return ensure(join(env.LOCALAPPDATA, 'ClaudeReels'));
  if (process.platform === 'darwin') return ensure(join(homedir(), 'Library', 'Application Support', 'ClaudeReels'));
  return ensure(join(env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'), 'claude-reels'));
}

/** Where finished videos are kept so users find them with the file explorer ("Videos/Claude Reels"). */
export function videosDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.CLAUDE_REELS_OUTPUT) return ensure(resolve(env.CLAUDE_REELS_OUTPUT));
  const base = process.platform === 'darwin' ? join(homedir(), 'Movies') : join(homedir(), 'Videos');
  return ensure(join(base, 'Claude Reels'));
}

export const subdir = (...parts: string[]): string => ensure(join(dataDir(), ...parts));

export function isInside(parent: string, child: string): boolean {
  const norm = (p: string) => {
    const r = resolve(p);
    return process.platform === 'win32' ? r.toLowerCase() : r;
  };
  const p = norm(parent);
  const c = norm(child);
  return c === p || c.startsWith(p.endsWith(sep) ? p : p + sep);
}

export function toPosix(p: string): string {
  return p.split(sep).join('/').replace(/\\/g, '/');
}

/** File-system safe, readable name ("Nowe meble – wiosna" → "nowe-meble-wiosna"). */
export function slugify(text: string, max = 40): string {
  const s = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .replace(/ß/g, 'ss')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
  return s || 'rolka';
}
