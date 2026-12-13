import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareVersions } from '../installer/configure.ts';
import { subdir } from './paths.ts';

export const RELEASES_URL = 'https://github.com/tomek-kowalski/reel-mcp/releases/latest';
const API = 'https://api.github.com/repos/tomek-kowalski/reel-mcp/releases?per_page=10';

/**
 * Checks at most once a day whether a newer Claude Reels release exists (no personal data is sent).
 * Returns the newer version or null. Never throws; offline use is fine.
 */
export async function newerVersion(current: string, now = Date.now()): Promise<string | null> {
  if (process.env.CLAUDE_REELS_NO_UPDATE_CHECK) return null;
  const cache = join(subdir(), 'update-check.json');
  try {
    if (existsSync(cache)) {
      const c = JSON.parse(readFileSync(cache, 'utf8')) as { at: number; latest: string | null };
      if (now - c.at < 24 * 3600_000) return c.latest && compareVersions(c.latest, current) > 0 ? c.latest : null;
    }
    const res = await fetch(API, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'claude-reels-update-check' }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const releases = (await res.json()) as Array<{ tag_name: string; draft: boolean; prerelease: boolean }>;
    const latest = releases.filter((r) => !r.draft && !r.prerelease && r.tag_name.startsWith('desktop-v')).map((r) => r.tag_name.slice('desktop-v'.length)).sort(compareVersions).pop() ?? null;
    writeFileSync(cache, JSON.stringify({ at: now, latest }));
    return latest && compareVersions(latest, current) > 0 ? latest : null;
  } catch {
    return null;
  }
}
