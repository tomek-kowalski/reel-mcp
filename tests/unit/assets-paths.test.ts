import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { videoConfigSchema } from '../../plugins/reels/schemas/src/index.ts';
import { assetKind, collectAssetRefs, resolveRef, validateAssets } from '../../plugins/reels/core/src/assets.ts';
import { dataDir, isInside, projectsDir, reelsHome, resolveProjectDir, toPosix } from '../../plugins/reels/core/src/paths.ts';
import { cleanup, minimalProject, tempDir, writeJson } from '../helpers.ts';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach(cleanup));

describe('asset resolution', () => {
  it('detects asset kinds by extension (case-insensitive, ignoring query)', () => {
    expect(assetKind('a/b.MP4')).toBe('video');
    expect(assetKind('logo.svg')).toBe('svg');
    expect(assetKind('x.webp?v=2')).toBe('image');
    expect(assetKind('voice.m4a')).toBe('audio');
    expect(assetKind('font.woff2')).toBe('font');
    expect(assetKind('notes.txt')).toBeNull();
  });

  it('resolves project-relative paths, asset keys and https URLs', () => {
    const base = tempDir();
    dirs.push(base);
    const r = resolveRef('assets/a.png', base);
    expect(r.file).toBe(join(base, 'assets', 'a.png'));
    expect(r.publicPath).toBe('p/assets/a.png');
    const keyed = resolveRef('logo', base, { logo: { path: 'assets/brand/logo.svg' } });
    expect(keyed.file).toBe(join(base, 'assets', 'brand', 'logo.svg'));
    const url = resolveRef('https://cdn.example.com/x.mp4', base);
    expect(url.file).toBeNull();
    expect(url.url).toBe('https://cdn.example.com/x.mp4');
  });

  it('refuses references escaping the project via asset keys', () => {
    const base = tempDir();
    dirs.push(base);
    expect(() => resolveRef('evil', base, { evil: { path: '../../etc/x.png' } })).toThrow();
  });

  it('collects references from scenes, backgrounds, overlays and audio', () => {
    const c = videoConfigSchema.parse(
      minimalProject({
        background: { type: 'image', source: 'assets/bg.jpg' },
        scenes: [
          { id: 'd', type: 'product-demo', duration: 5, props: { source: 'recordings/r.mp4' }, overlays: [{ type: 'pip', source: 'assets/face.mp4' }] },
          { id: 'g', type: 'gallery', duration: 5, props: { images: [{ source: 'assets/1.png' }, { source: 'assets/2.png' }] } },
        ],
        audio: { music: { source: 'assets/m.mp3', license: 'CC0' } },
      }),
    );
    const refs = collectAssetRefs(c).map((r) => r.ref).sort();
    expect(refs).toEqual(['assets/1.png', 'assets/2.png', 'assets/bg.jpg', 'assets/face.mp4', 'assets/m.mp3', 'recordings/r.mp4']);
  });

  it('reports missing, empty, unsupported and wrong-kind assets', () => {
    const base = tempDir();
    dirs.push(base);
    mkdirSync(join(base, 'assets'), { recursive: true });
    writeFileSync(join(base, 'assets', 'empty.png'), '');
    writeFileSync(join(base, 'assets', 'song.mp3'), 'x');
    writeFileSync(join(base, 'assets', 'doc.txt'), 'x');
    const c = videoConfigSchema.parse(
      minimalProject({
        recordings: [{ id: 'demo', url: 'http://localhost' }],
        scenes: [
          { id: 'a', type: 'product-demo', duration: 4, props: { source: 'recordings/demo.mp4' } },
          { id: 'b', type: 'product-intro', duration: 4, props: { name: 'X', image: 'assets/empty.png' } },
          { id: 'c', type: 'product-intro', duration: 4, props: { name: 'X', image: 'assets/song.mp3' } },
          { id: 'd', type: 'product-intro', duration: 4, props: { name: 'X', image: 'assets/doc.txt' } },
        ],
      }),
    );
    const r = validateAssets(c, base);
    const codes = r.errors.map((e) => e.code);
    expect(codes).toContain('asset.missing');
    expect(r.errors.find((e) => e.code === 'asset.missing')!.message).toMatch(/reels record/);
    expect(codes).toContain('asset.empty');
    expect(codes).toContain('asset.wrong-kind');
    expect(codes).toContain('asset.unsupported');
  });
});

describe('cross-platform paths', () => {
  it('converts separators to forward slashes', () => {
    expect(toPosix(['a', 'b', 'c.mp4'].join(sep))).toBe('a/b/c.mp4');
    expect(toPosix('a\\b\\c')).toBe('a/b/c');
  });

  it('checks containment without being fooled by prefixes', () => {
    const base = tempDir();
    dirs.push(base);
    expect(isInside(base, join(base, 'x', 'y'))).toBe(true);
    expect(isInside(base, base)).toBe(true);
    expect(isInside(base, `${base}-other`)).toBe(false);
    expect(isInside(join(base, 'a'), join(base, 'b'))).toBe(false);
    if (process.platform === 'win32') expect(isInside(base.toUpperCase(), join(base.toLowerCase(), 'x'))).toBe(true);
  });

  it('resolves writable locations from the environment, never the plugin directory', () => {
    const env = { REELS_HOME: join('/tmp', 'rh'), CLAUDE_PLUGIN_DATA: join('/tmp', 'pd') } as NodeJS.ProcessEnv;
    expect(reelsHome(env)).toMatch(/rh$/);
    expect(dataDir(env)).toMatch(/pd$/);
    expect(dataDir({ ...env, REELS_DATA_DIR: join('/tmp', 'dd') })).toMatch(/dd$/);
    expect(dataDir({ REELS_HOME: join('/tmp', 'rh') } as NodeJS.ProcessEnv)).toMatch(/rh[\\/]engine$/);
    expect(projectsDir(join('/w'), {} as NodeJS.ProcessEnv)).toMatch(/[\\/]w[\\/]reels-projects$/);
  });

  it('resolves a project by directory or by id', () => {
    const cwd = tempDir();
    dirs.push(cwd);
    writeJson(join(cwd, 'reels-projects', 'promo', 'project.json'), minimalProject());
    expect(resolveProjectDir('promo', cwd, {} as NodeJS.ProcessEnv)).toBe(join(cwd, 'reels-projects', 'promo'));
    expect(resolveProjectDir(join('reels-projects', 'promo'), cwd, {} as NodeJS.ProcessEnv)).toBe(join(cwd, 'reels-projects', 'promo'));
    expect(resolveProjectDir(join(cwd, 'reels-projects', 'promo', 'project.json'), cwd, {} as NodeJS.ProcessEnv)).toBe(join(cwd, 'reels-projects', 'promo'));
  });
});
