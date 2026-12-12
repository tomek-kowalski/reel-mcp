import { readFileSync } from 'node:fs';
import { platformProfileSchema, type PlatformId, type PlatformProfile, type SafeZone } from '../../schemas/src/index.ts';
import { enginePath } from './paths.ts';

let cached: Record<string, PlatformProfile> | null = null;

/** Loads platform profiles from config/platforms.json (single source of platform values). */
export function loadPlatforms(): Record<string, PlatformProfile> {
  if (cached) return cached;
  const raw = JSON.parse(readFileSync(enginePath('config', 'platforms.json'), 'utf8')) as Record<string, unknown>;
  const out: Record<string, PlatformProfile> = {};
  for (const [id, value] of Object.entries(raw)) out[id] = platformProfileSchema.parse(value);
  cached = out;
  return out;
}

export function getPlatform(id: PlatformId): PlatformProfile {
  const p = loadPlatforms()[id];
  if (!p) throw new Error(`Unknown platform "${id}"`);
  return p;
}

/** Combined safe zone: the strictest margin of all target platforms, unless overridden. */
export function effectiveSafeZone(platforms: PlatformId[], override?: SafeZone): SafeZone {
  if (override) return override;
  const zones = platforms.map((p) => getPlatform(p).safeZone);
  return {
    top: Math.max(...zones.map((z) => z.top)),
    bottom: Math.max(...zones.map((z) => z.bottom)),
    left: Math.max(...zones.map((z) => z.left)),
    right: Math.max(...zones.map((z) => z.right)),
  };
}
