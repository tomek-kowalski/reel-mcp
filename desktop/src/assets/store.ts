import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { subdir } from '../deps/paths.ts';
import type { Asset } from './types.ts';

/** Library of prepared assets in the internal data folder (one folder per asset). */
export function newAssetId(): string {
  return `a${randomBytes(5).toString('hex')}`;
}

export function assetDir(id: string): string {
  if (!/^a[0-9a-f]{10}$/.test(id) && !/^m-[a-z]+$/.test(id)) throw new Error(`Invalid asset id ${id}`);
  const dir = join(subdir('assets'), id);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function saveAsset(asset: Asset): Asset {
  writeFileSync(join(assetDir(asset.id), 'meta.json'), JSON.stringify(asset, null, 2), 'utf8');
  return asset;
}

export function getAsset(id: string): Asset | null {
  try {
    const file = join(assetDir(id), 'meta.json');
    if (!existsSync(file)) return null;
    const a = JSON.parse(readFileSync(file, 'utf8')) as Asset;
    return existsSync(a.file) ? a : null;
  } catch {
    return null;
  }
}

export function getAssets(ids: string[]): Map<string, Asset> {
  const out = new Map<string, Asset>();
  for (const id of ids) {
    const a = getAsset(id);
    if (a) out.set(id, a);
  }
  return out;
}

/** Short description for Claude (never shown to the user as-is). */
export function describeAsset(a: Asset): string {
  const dims = a.width && a.height ? `${a.width}×${a.height}` : '';
  const dur = a.durationSeconds ? `${a.durationSeconds.toFixed(1)} s` : '';
  const orient = a.width && a.height ? (a.height > a.width * 1.1 ? 'portrait' : a.width > a.height * 1.1 ? 'landscape' : 'square') : '';
  const base = `${a.id}: ${a.kind} "${a.name}" ${[dims, orient, dur, a.hasAlpha ? 'transparent (logo-like)' : ''].filter(Boolean).join(', ')}`;
  const v = a.video;
  if (!v) return base;
  const sound = v.analysis.hasAudio ? `sound ${Math.round(v.analysis.soundRatio * 100)}% of the time` : 'no sound';
  const frag = v.analysis.segments.map((g) => `${g.start.toFixed(1)}–${g.end.toFixed(1)} s`).join(', ');
  return `${base}, ${sound}; suggested fragments: ${frag || 'whole clip'}`;
}
