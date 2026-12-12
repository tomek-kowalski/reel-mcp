import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Directory of the engine (the plugin directory, or its copy in the plugin data dir).
 * Never written to: treat it as read-only.
 */
export const ENGINE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function enginePath(...parts: string[]): string {
  return join(ENGINE_ROOT, ...parts);
}

/** User-level home for brand profiles and preferences. Survives plugin updates and uninstalls. */
export function reelsHome(env: NodeJS.ProcessEnv = process.env): string {
  if (env.REELS_HOME) return resolve(env.REELS_HOME);
  return join(homedir(), '.reels');
}

/** Writable cache for the installed engine and its node_modules. */
export function dataDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.REELS_DATA_DIR) return resolve(env.REELS_DATA_DIR);
  if (env.CLAUDE_PLUGIN_DATA) return resolve(env.CLAUDE_PLUGIN_DATA);
  return join(reelsHome(env), 'engine');
}

/** Where projects are created: ./reels-projects in the user's working directory by default. */
export function projectsDir(cwd: string = process.cwd(), env: NodeJS.ProcessEnv = process.env): string {
  if (env.REELS_PROJECTS_DIR) return resolve(cwd, env.REELS_PROJECTS_DIR);
  return join(cwd, 'reels-projects');
}

/**
 * Resolves a project argument: a directory containing project.json (absolute or relative to
 * cwd), or a project id under the projects directory.
 */
export function resolveProjectDir(arg: string, cwd: string = process.cwd(), env: NodeJS.ProcessEnv = process.env): string {
  const direct = isAbsolute(arg) ? arg : resolve(cwd, arg);
  if (existsSync(join(direct, 'project.json'))) return direct;
  const byId = join(projectsDir(cwd, env), arg);
  if (existsSync(join(byId, 'project.json'))) return byId;
  if (arg.endsWith('project.json') && existsSync(direct)) return dirname(direct);
  return direct;
}

/** True when `child` is inside `parent` (or equal). Case-insensitive on Windows. */
export function isInside(parent: string, child: string): boolean {
  const norm = (p: string) => {
    const r = resolve(p);
    return process.platform === 'win32' ? r.toLowerCase() : r;
  };
  const p = norm(parent);
  const c = norm(child);
  return c === p || c.startsWith(p.endsWith(sep) ? p : p + sep);
}

/** Converts OS paths to forward-slash paths (for URLs and JSON). */
export function toPosix(p: string): string {
  return p.split(sep).join('/').replace(/\\/g, '/');
}
