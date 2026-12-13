import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { closeSharedBrowser, sharedBrowser } from '../../src/deps/browser.ts';
import { ffmpeg, ffprobe } from '../../src/validation/ffmpeg.ts';
import { cleanup, connect, ROOT, tempDir, text, writePhoto, type Connected } from '../helpers.ts';

/**
 * Real conversions and renders through the built extension server (no mocks): unusual file
 * formats, a website, brand memory, revisions (shorter, German version, music) and recovery.
 */
let work: string;
let conn: Connected;
let site: Server;
let siteUrl: string;
const photosDir = join(ROOT, 'examples', 'demo-photos');
const photos = () => readdirSync(photosDir).map((f) => join(photosDir, f));
const ids = (r: unknown) => [...text(r as never).matchAll(/(a[0-9a-f]{10}):/g)].map((m) => m[1]!);
const sc = <T,>(r: unknown) => (r as { structuredContent: T }).structuredContent;

async function waitReady(reelId: string): Promise<string> {
  for (let i = 0; i < 400; i++) {
    const s = text((await conn.client.callTool({ name: 'reel_status', arguments: { reelId } })) as never);
    if (!/being created/.test(s)) return s;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error('timeout');
}

function bmp24(file: string, w: number, h: number): void {
  const row = Math.ceil((w * 3) / 4) * 4;
  const buf = Buffer.alloc(54 + row * h);
  buf.write('BM', 0, 'latin1');
  buf.writeUInt32LE(buf.length, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(w, 18);
  buf.writeInt32LE(h, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(row * h, 34);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) buf.set([40 + (x % 200), 90, 180 - (y % 150)], 54 + y * row + x * 3);
  writeFileSync(file, buf);
}

const brief = (over: Record<string, unknown>) => ({
  instruction: 'Przygotuj krótką rolkę o naszych szafkach.',
  title: 'Szafki test',
  subject: 'Szafki',
  headline: 'Szafki na wymiar',
  keyPoints: ['Cztery wykończenia'],
  callToAction: 'Zapytaj o wycenę',
  targetSeconds: 8,
  facebookDescription: 'Szafki na wymiar.',
  instagramDescription: 'Szafki na wymiar.',
  ...over,
});

beforeAll(async () => {
  work = tempDir('claude-reels-int-');
  // A small local website with real HTML, CSS, images and a logo.
  const img = readFileSync(photos()[0]!);
  const logo = join(work, 'logo.png');
  writePhoto(logo, 400, 160, 20);
  site = createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><html lang="pl"><head><title>Stolarnia Testowa – szafki na wymiar</title>
<meta name="description" content="Szafki na wymiar z drewna dębowego i orzechowego."><meta property="og:image" content="/hero.jpg">
<link rel="stylesheet" href="/s.css"></head><body><img class="logo" src="/logo.png"><h1>Szafki na wymiar</h1>
<p>Każdą szafkę projektujemy indywidualnie i wykonujemy w naszej stolarni.</p><img src="/p1.jpg" width="900"><div style="height:2400px"></div></body></html>`);
    } else if (req.url === '/s.css') res.writeHead(200, { 'content-type': 'text/css' }).end(':root{--brand-primary:#8A3C1C} h1{color:#8A3C1C;font-family:"Lora",serif}');
    else if (req.url === '/logo.png') res.writeHead(200, { 'content-type': 'image/png' }).end(readFileSync(logo));
    else if (req.method !== 'GET') res.writeHead(500).end('mutation');
    else res.writeHead(200, { 'content-type': 'image/jpeg' }).end(img);
  });
  await new Promise<void>((r) => site.listen(0, '127.0.0.1', () => r()));
  siteUrl = `http://127.0.0.1:${(site.address() as AddressInfo).port}/`;
  conn = await connect({ CLAUDE_REELS_DATA: join(work, 'data'), CLAUDE_REELS_OUTPUT: join(work, 'videos'), CLAUDE_REELS_TEST_NO_OPEN: '1' });
}, 300_000);

afterAll(async () => {
  await conn?.close();
  await closeSharedBrowser();
  site?.close();
  if (work) cleanup(work);
});

describe('asset processing (any format, any size)', () => {
  it('converts WebP, BMP, SVG, huge photos and WebM clips; explains HEIC and broken files', async () => {
    const dir = join(work, 'in');
    mkdirSync(dir, { recursive: true });
    const browser = await sharedBrowser();
    const page = await browser.newPage();
    const webp = await page.evaluate(async () => {
      const c = new OffscreenCanvas(900, 700);
      const x = c.getContext('2d')!;
      x.fillStyle = '#3a7';
      x.fillRect(0, 0, 900, 700);
      const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp' })).arrayBuffer());
      return Array.from(b);
    });
    await page.close();
    writeFileSync(join(dir, 'zdjecie.webp'), Buffer.from(webp));
    bmp24(join(dir, 'skan.bmp'), 640, 480);
    writeFileSync(join(dir, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120"><rect width="400" height="120" rx="20" fill="#C2410C"/><text x="20" y="80" font-size="60" fill="#fff">LOGO</text></svg>');
    writePhoto(join(dir, 'duze.png'), 5000, 3200, 40);
    writePhoto(join(dir, 'frame.png'), 640, 480, 200);
    await ffmpeg(['-y', '-loop', '1', '-i', join(dir, 'frame.png'), '-t', '2', '-pix_fmt', 'yuv420p', '-c:v', 'libvpx', '-b:v', '500k', join(dir, 'klip.webm')]);
    writeFileSync(join(dir, 'iphone.heic'), Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic'), Buffer.alloc(200)]));
    writeFileSync(join(dir, 'uszkodzone.jpg'), Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(5000, 7)]));
    copyFileSync(join(dir, 'frame.png'), join(dir, 'zle-rozszerzenie.mp4'));

    const r = await conn.client.callTool({ name: 'add_media', arguments: { paths: readdirSync(dir).map((f) => join(dir, f)), language: 'pl' } }, { timeout: 600_000 });
    const s = sc<{ assets: Array<{ name: string; kind: string }>; problems: string[] }>(r);
    const names = s.assets.map((a) => `${a.name}:${a.kind}`).sort();
    expect(names).toEqual(['duze.png:image', 'frame.png:image', 'klip.webm:video', 'logo.svg:image', 'skan.bmp:image', 'zdjecie.webp:image', 'zle-rozszerzenie.mp4:image'].sort());
    expect(text(r as never)).toMatch(/duze\.png" 2160×1382/);
    expect(s.problems.join(' ')).toContain('iphone.heic');
    expect(s.problems.join(' ')).toContain('Najbardziej zgodne');
    expect(s.problems.join(' ')).toContain('uszkodzone.jpg');
    // The WebM clip became a browser-friendly H.264 MP4.
    const clipLine = text(r as never).split('\n').find((l) => l.includes('klip.webm'))!;
    const clipId = clipLine.slice(0, 11);
    const clip = JSON.parse(readFileSync(join(work, 'data', 'assets', clipId, 'meta.json'), 'utf8')) as { file: string };
    expect((await ffprobe(clip.file)).streams[0]!.codec_name).toBe('h264');
  });
});

describe('website, brand memory, revisions and recovery', () => {
  let reelId = '';
  let photoIds: string[] = [];

  it('reads a website: texts, colours, fonts, images, logo and a scroll recording', async () => {
    const r = await conn.client.callTool({ name: 'analyze_website', arguments: { url: siteUrl } }, { timeout: 600_000 });
    const t = text(r as never);
    expect(t).toContain('Stolarnia Testowa');
    expect(t).toContain('#8A3C1C');
    expect(t).toContain('Lora');
    expect(t).toMatch(/Logo: a[0-9a-f]{10}/);
    expect(t).toMatch(/Scroll recording \(use as websiteRecording\): a[0-9a-f]{10}: video/);
    expect((r as { content: Array<{ type: string }> }).content.some((c) => c.type === 'image')).toBe(true);
  });

  it('remembers the company identity from a plain-language request', async () => {
    const logo = ids(await conn.client.callTool({ name: 'add_media', arguments: { paths: [join(work, 'logo.png')], purpose: 'logo' } }));
    const r = await conn.client.callTool({ name: 'remember_brand', arguments: { companyName: 'Stolarnia Testowa', logo: logo[0], colors: { primary: '#8A3C1C' }, website: 'stolarnia.example', language: 'pl' } });
    expect(text(r as never)).toContain('Saved company identity "Stolarnia Testowa"');
    expect(text((await conn.client.callTool({ name: 'show_brand', arguments: {} })) as never)).toContain('#8A3C1C');
  });

  it('creates a reel with the saved brand and recovers from a missing photo', async () => {
    photoIds = ids(await conn.client.callTool({ name: 'add_media', arguments: { paths: photos().slice(0, 3) } }, { timeout: 600_000 }));
    const r = await conn.client.callTool({ name: 'create_reel', arguments: brief({ photos: [...photoIds, 'a0000000000'], music: 'calm' }) }, { timeout: 600_000 });
    reelId = sc<{ reelId: string }>(r).reelId;
    const s = await waitReady(reelId);
    expect(s).toMatch(/is ready \(8\.\d s, pl\)/);
    expect(s).toContain('Quality check: passed');
    const cfg = JSON.parse(readFileSync(join(work, 'data', 'jobs', reelId, 'v1', 'config.json'), 'utf8')) as { scenes: Array<{ type: string; props: { showLogo?: boolean } }>; audio: { music?: unknown } };
    expect(cfg.scenes.at(-1)!.props.showLogo).toBe(true);
    expect(cfg.audio.music).toBeTruthy();
    const p = await ffprobe(join(work, 'videos', 'szafki-test', 'szafki-test.mp4'));
    expect(p.streams.map((x) => x.codec_name).sort()).toEqual(['aac', 'h264']);
  });

  it('makes a German version on request, keeping the same photos', async () => {
    const r = await conn.client.callTool(
      {
        name: 'revise_reel',
        arguments: {
          reelId,
          changes: { language: 'de', headline: 'Maßgefertigte Schränke', keyPoints: ['Vier Holzoberflächen'], callToAction: 'Angebot anfragen', facebookDescription: 'Maßgefertigte Schränke.', instagramDescription: 'Maßgefertigte Schränke.' },
        },
      },
      { timeout: 600_000 },
    );
    expect(sc<{ version: number }>(r).version).toBe(2);
    const s = await waitReady(reelId);
    expect(s).toMatch(/is ready \(8\.\d s, de\)/);
    const files = readdirSync(join(work, 'videos', 'szafki-test'));
    expect(files).toEqual(expect.arrayContaining(['szafki-test-v2-de.mp4', 'szafki-test-v2-de-cover.png', 'facebook-beschreibung-v2-de.txt']));
    const cfg = JSON.parse(readFileSync(join(work, 'data', 'jobs', reelId, 'v2', 'config.json'), 'utf8')) as { language: string; scenes: Array<{ type: string; props: { images?: unknown[] } }> };
    expect(cfg.language).toBe('de');
    expect(JSON.stringify(cfg)).toContain(photoIds[0]);
  });

  it('makes a shorter, more dynamic version without music', async () => {
    await conn.client.callTool({ name: 'revise_reel', arguments: { reelId, changes: { targetSeconds: 6, style: 'dynamic', music: 'none' } } }, { timeout: 600_000 });
    const s = await waitReady(reelId);
    expect(s).toMatch(/is ready \(6\.\d s, de\)/);
    const p = await ffprobe(join(work, 'videos', 'szafki-test', 'szafki-test-v3-de.mp4'));
    expect(p.streams.some((x) => x.codec_type === 'audio')).toBe(false);
  });

  it('shrinks very long texts instead of letting them overflow', async () => {
    const r = await conn.client.callTool(
      { name: 'create_reel', arguments: brief({ title: 'Lange Texte', language: 'de', headline: 'Donaudampfschifffahrtsgesellschaftskapitän empfiehlt Kleiderschrankinnenbeleuchtung', keyPoints: ['Rechtsschutzversicherungsgesellschaften lieben Schubladen'], photos: photoIds.slice(0, 1) }) },
      { timeout: 600_000 },
    );
    const s = await waitReady(sc<{ reelId: string }>(r).reelId);
    expect(s).toContain('is ready');
    expect(existsSync(join(work, 'videos', 'lange-texte', 'lange-texte.mp4'))).toBe(true);
  });

  it('prepares a publishing hand-off without publishing', async () => {
    const t = text((await conn.client.callTool({ name: 'prepare_publication', arguments: { reelId } })) as never);
    expect(t).toContain('Nothing was published');
  });
});
