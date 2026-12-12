import { existsSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import type { VideoConfig } from '../../schemas/src/index.ts';
import { isInside, toPosix } from './paths.ts';
import { Report } from './report.ts';

export type AssetKind = 'image' | 'svg' | 'video' | 'audio' | 'font' | 'timeline';

const EXTENSIONS: Record<string, AssetKind> = {
  '.png': 'image',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.webp': 'image',
  '.gif': 'image',
  '.avif': 'image',
  '.svg': 'svg',
  '.mp4': 'video',
  '.m4v': 'video',
  '.mov': 'video',
  '.webm': 'video',
  '.mp3': 'audio',
  '.wav': 'audio',
  '.m4a': 'audio',
  '.aac': 'audio',
  '.ogg': 'audio',
  '.opus': 'audio',
  '.woff': 'font',
  '.woff2': 'font',
  '.ttf': 'font',
  '.otf': 'font',
  '.json': 'timeline',
};

export function assetKind(path: string): AssetKind | null {
  const clean = path.split('?')[0]!.split('#')[0]!;
  return EXTENSIONS[extname(clean).toLowerCase()] ?? null;
}

export interface ResolvedAsset {
  ref: string;
  /** Absolute file path, or null for https URLs. */
  file: string | null;
  url: string | null;
  kind: AssetKind | null;
  /** Path inside the render bundle's public directory. */
  publicPath: string;
}

/** Resolves a reference relative to `baseDir`; refuses paths escaping the base directory. */
export function resolveRef(ref: string, baseDir: string, assets: VideoConfig['assets'] = {}, publicPrefix = 'p'): ResolvedAsset {
  const entry = assets[ref];
  const target = entry ? entry.path : ref;
  if (target.startsWith('https://')) {
    return { ref, file: null, url: target, kind: assetKind(target), publicPath: target };
  }
  const file = resolve(baseDir, target);
  if (!isInside(baseDir, file)) throw new Error(`Asset "${ref}" points outside its directory`);
  return { ref, file, url: null, kind: entry?.type === 'recording' ? 'video' : assetKind(target), publicPath: `${publicPrefix}/${toPosix(target)}` };
}

const MEDIA_KEYS = new Set(['source', 'image', 'avatar', 'logo', 'media', 'problemMedia', 'solutionMedia', 'timeline']);

/** Collects every asset reference used by the project, with the JSON path where it appears. */
export function collectAssetRefs(config: VideoConfig): Array<{ ref: string; path: string; expect: AssetKind[] }> {
  const out: Array<{ ref: string; path: string; expect: AssetKind[] }> = [];
  const visual: AssetKind[] = ['image', 'svg', 'video'];
  const walk = (v: unknown, path: string, key: string) => {
    if (typeof v === 'string') {
      if (MEDIA_KEYS.has(key)) out.push({ ref: v, path, expect: key === 'timeline' ? ['timeline'] : visual });
      return;
    }
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`, key));
    else if (typeof v === 'object' && v !== null) {
      for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`, k);
    }
  };
  config.scenes.forEach((s, i) => {
    if (s.type !== 'custom') walk(s.props, `scenes[${i}].props`, '');
    if (s.background) walk(s.background, `scenes[${i}].background`, '');
    walk(s.overlays, `scenes[${i}].overlays`, '');
  });
  walk(config.background, 'background', '');
  walk(config.output.cover, 'output.cover', '');
  if (config.audio.music) out.push({ ref: config.audio.music.source, path: 'audio.music.source', expect: ['audio', 'video'] });
  for (const [lang, vo] of Object.entries(config.audio.voiceover)) {
    if (vo.file) out.push({ ref: vo.file, path: `audio.voiceover.${lang}.file`, expect: ['audio', 'video'] });
    vo.segments.forEach((seg, i) => seg.file && out.push({ ref: seg.file, path: `audio.voiceover.${lang}.segments[${i}].file`, expect: ['audio', 'video'] }));
  }
  return out;
}

/** Checks that every referenced asset exists, has a supported type and the expected kind. */
export function validateAssets(config: VideoConfig, projectDir: string, report: Report = new Report()): Report {
  const recordingOutputs = new Set(config.recordings.map((r) => `recordings/${r.id}.mp4`));
  for (const { ref, path, expect } of collectAssetRefs(config)) {
    let asset: ResolvedAsset;
    try {
      asset = resolveRef(ref, projectDir, config.assets);
    } catch (e) {
      report.error('asset.outside', (e as Error).message, path);
      continue;
    }
    if (!asset.kind) {
      report.error('asset.unsupported', `Unsupported file type for "${ref}"`, path, { supported: Object.keys(EXTENSIONS) });
      continue;
    }
    if (!expect.includes(asset.kind)) {
      report.error('asset.wrong-kind', `"${ref}" is a ${asset.kind} file, expected ${expect.join(' or ')}`, path);
    }
    if (asset.url) {
      report.recommend('asset.remote', `"${ref}" is loaded over the network during rendering; download it into assets/ for reproducible renders`, path);
      continue;
    }
    if (!existsSync(asset.file!)) {
      const pending = recordingOutputs.has(toPosix(ref)) ? ' (run "reels record" to create it)' : '';
      report.error('asset.missing', `Asset not found: ${ref}${pending}`, path, { file: asset.file });
      continue;
    }
    if (statSync(asset.file!).size === 0) report.error('asset.empty', `Asset is empty: ${ref}`, path);
  }
  for (const [key, entry] of Object.entries(config.assets)) {
    if ((entry.type === 'audio' || entry.type === 'video' || entry.type === 'image') && !entry.license && !entry.path.startsWith('recordings/')) {
      report.recommend('asset.license', `Asset "${key}" has no licence/origin recorded`, `assets.${key}`);
    }
  }
  return report;
}

export function projectFile(projectDir: string, ...parts: string[]): string {
  return join(projectDir, ...parts);
}
