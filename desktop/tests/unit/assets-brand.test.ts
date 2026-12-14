import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { detectType } from '../../src/assets/detect.ts';
import { analyzeHtml, normalizeUrl } from '../../src/assets/website.ts';
import { brandUpdateSchema, defaultBrand, listBrands, saveBrand } from '../../src/brand/store.ts';
import { buildHandoff } from '../../src/publish/handoff.ts';
import { dataDir, videosDir } from '../../src/deps/paths.ts';
import { cleanup, tempDir } from '../helpers.ts';
import type { Asset } from '../../src/assets/types.ts';

let dir: string;
beforeEach(() => {
  dir = tempDir();
  process.env.CLAUDE_REELS_DATA = join(dir, 'data');
  process.env.CLAUDE_REELS_OUTPUT = join(dir, 'videos');
});
afterEach(() => {
  delete process.env.CLAUDE_REELS_DATA;
  delete process.env.CLAUDE_REELS_OUTPUT;
  cleanup(dir);
});

function file(name: string, bytes: number[] | string): string {
  const p = join(dir, name);
  writeFileSync(p, typeof bytes === 'string' ? bytes : Buffer.from([...bytes, ...new Array(64).fill(0)]));
  return p;
}

describe('file type detection (extensions are not trusted)', () => {
  it('recognises images, videos and audio by content', () => {
    expect(detectType(file('a.png', [0xff, 0xd8, 0xff]))).toEqual({ kind: 'image', format: 'jpeg' });
    expect(detectType(file('a.jpg', [0x89, 0x50, 0x4e, 0x47]))).toEqual({ kind: 'image', format: 'png' });
    expect(detectType(file('a', [...Buffer.from('RIFF0000WEBP')]))).toEqual({ kind: 'image', format: 'webp' });
    expect(detectType(file('b', [...Buffer.from('GIF89a')]))).toEqual({ kind: 'image', format: 'gif' });
    expect(detectType(file('c', [...Buffer.from('BM')]))).toEqual({ kind: 'image', format: 'bmp' });
    expect(detectType(file('d', [0, 0, 0, 0x18, ...Buffer.from('ftypisom')]))).toEqual({ kind: 'video', format: 'mp4' });
    expect(detectType(file('e', [0, 0, 0, 0x18, ...Buffer.from('ftypqt  ')]))).toEqual({ kind: 'video', format: 'mov' });
    expect(detectType(file('f.webm', [0x1a, 0x45, 0xdf, 0xa3]))).toEqual({ kind: 'video', format: 'webm' });
    expect(detectType(file('g', [...Buffer.from('ID3')]))).toEqual({ kind: 'audio', format: 'mp3' });
    expect(detectType(file('h', [...Buffer.from('RIFF0000WAVE')]))).toEqual({ kind: 'audio', format: 'wav' });
    expect(detectType(file('i.svg', '<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toEqual({ kind: 'image', format: 'svg' });
  });
  it('flags iPhone HEIC photos and unknown files', () => {
    expect(detectType(file('p.heic', [0, 0, 0, 0x18, ...Buffer.from('ftypheic')]))).toMatchObject({ format: 'heic', unsupported: true });
    expect(detectType(file('x.txt', 'hello world'))).toEqual({ kind: 'unknown' });
  });
});

describe('website analysis', () => {
  const html = `<!doctype html><html lang="pl"><head><title>Meble Kowal – szafy na wymiar</title>
    <meta name="description" content="Szafy i komody na wymiar z litego drewna.">
    <meta property="og:image" content="/img/hero.jpg"><meta name="theme-color" content="#0087FE">
    <link rel="apple-touch-icon" href="/icon-180.png"><style>:root{--brand-primary:#C2410C;--text:#222222} .btn{background:#C2410C;color:#ffffff}</style></head>
    <body><img class="site-logo" src="/logo.png" alt="Meble Kowal"><h1>Szafy na wymiar</h1><h2>Dąb, orzech &amp; jesion</h2>
    <p>Projektujemy i wykonujemy szafy na wymiar od 2009 roku w naszej stolarni pod Krakowem.</p>
    <img src="/img/szafa-1.jpg" width="800"><img src="/img/icon.png" width="32"><img data-src="/img/lazy.jpg"><img srcset="/img/s-400.jpg 400w, /img/s-1200.jpg 1200w" src="/img/s-400.jpg"></body></html>`;
  it('extracts texts, language, colours, images and logo candidates', () => {
    const r = analyzeHtml(html, 'https://meble.example/', 'body{font-family:"Lora",serif}');
    expect(r.title).toBe('Meble Kowal – szafy na wymiar');
    expect(r.description).toContain('litego drewna');
    expect(r.headings).toEqual(['Szafy na wymiar', 'Dąb, orzech & jesion']);
    expect(r.paragraphs[0]).toContain('od 2009 roku');
    expect(r.language).toBe('pl');
    expect(r.colors.slice(0, 2)).toEqual(['#0087FE', '#C2410C']);
    expect(r.fonts).toEqual(['Lora']);
    expect(r.imageUrls).toEqual(['https://meble.example/img/hero.jpg', 'https://meble.example/img/szafa-1.jpg', 'https://meble.example/img/lazy.jpg', 'https://meble.example/img/s-1200.jpg']);
    expect(r.logoUrls).toEqual(['https://meble.example/logo.png', 'https://meble.example/icon-180.png']);
  });
  it('normalizes addresses users type', () => {
    expect(normalizeUrl('foreachurl.app')).toBe('https://foreachurl.app/');
    expect(normalizeUrl(' http://example.com/x ')).toBe('http://example.com/x');
    expect(() => normalizeUrl('ftp://x')).toThrow();
  });
});

describe('brand profiles from plain-language requests', () => {
  const logo = (): Asset => {
    const f = join(dir, 'logo.png');
    writeFileSync(f, 'png');
    return { id: 'aaaaaaaaaaa', kind: 'image', name: 'logo.png', file: f, thumb: null, width: 400, height: 200, durationSeconds: null, hasAlpha: true, palette: [], source: 'user', origin: 'logo.png', createdAt: '' };
  };
  it('saves, updates and selects the company identity', () => {
    expect(defaultBrand()).toBeNull();
    const first = saveBrand(brandUpdateSchema.parse({ companyName: 'Meble Kowal', colors: { primary: '#C2410C' }, website: 'meble.example', language: 'pl' }), logo());
    expect(first.profile.logos.light).toBe('logo.png');
    expect(first.profile.colors.background).toMatch(/^#[0-9A-F]{6}$/);
    expect(first.profile.website).toBe('https://meble.example');
    const second = saveBrand(brandUpdateSchema.parse({ companyName: 'Meble Kowal', tone: 'ciepły, rzemieślniczy' }), null);
    expect(second.profile.colors.primary).toBe('#C2410C');
    expect(second.profile.logos.light).toBe('logo.png');
    expect(second.profile.tone.description).toBe('ciepły, rzemieślniczy');
    expect(defaultBrand()!.profile.companyName).toBe('Meble Kowal');
    expect(listBrands()).toHaveLength(1);
  });
  it('rejects malformed colours', () => {
    expect(brandUpdateSchema.safeParse({ companyName: 'X', colors: { primary: 'red' } }).success).toBe(false);
  });
});

describe('paths and publishing hand-off', () => {
  it('keeps data internal and videos in the user Videos folder', () => {
    expect(dataDir()).toBe(join(dir, 'data'));
    expect(videosDir()).toBe(join(dir, 'videos'));
    delete process.env.CLAUDE_REELS_OUTPUT;
    expect(videosDir({ USERPROFILE: dir } as NodeJS.ProcessEnv)).toMatch(/Claude Reels$/);
    mkdirSync(join(dir, 'videos'), { recursive: true });
  });
  it('never marks content as approved for publishing', () => {
    const h = buildHandoff(
      { reelId: 'r12345678', title: 't', createdAt: '', versions: [] },
      { version: 1, state: 'COMPLETED', recovering: false, firstSetup: false, progress: 1, brief: {} as never, language: 'pl', errors: [], warnings: [], info: [], corrections: [], attempts: 1, owner: null, startedAt: '', result: { video: 'v.mp4', cover: 'c.png', facebookText: 'fb', instagramText: 'ig', durationSeconds: 15, validation: 'passed' } as never },
    );
    expect(h.approval).toEqual({ required: true, status: 'pending' });
    expect(h.footage).toBe('assembled-from-user-materials');
  });
});
