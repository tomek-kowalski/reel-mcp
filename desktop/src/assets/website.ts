import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sharedBrowser } from '../deps/browser.ts';
import { log } from '../deps/logger.ts';
import { ffmpeg } from '../validation/ffmpeg.ts';
import { toPosix } from '../deps/paths.ts';
import { importFiles, importImage } from './import.ts';
import { assetDir, newAssetId, saveAsset } from './store.ts';
import type { Asset } from './types.ts';

export interface WebsiteInfo {
  url: string;
  title: string;
  description: string;
  headings: string[];
  paragraphs: string[];
  language: string | null;
  colors: string[];
  fonts: string[];
  images: Asset[];
  logo: Asset | null;
  screenshot: Asset | null;
  recording: Asset | null;
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 ClaudeReels/0.1';

export function normalizeUrl(input: string): string {
  const s = input.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) && !/^https?:\/\//i.test(s)) throw new Error('Only http(s) addresses are supported');
  const url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  if (!/^https?:$/.test(url.protocol)) throw new Error('Only http(s) addresses are supported');
  return url.toString();
}

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();

const stripTags = (s: string) => decode(s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '));

function meta(html: string, key: string): string {
  const re = new RegExp(`<meta[^>]+(?:name|property)=["']${key}["'][^>]*>`, 'i');
  const tag = re.exec(html)?.[0] ?? '';
  return decode(/content=["']([^"']*)["']/i.exec(tag)?.[1] ?? '');
}

/** Pure HTML/CSS analysis (unit-tested): texts, colours, fonts, image and logo candidates. */
export function analyzeHtml(html: string, baseUrl: string, css = ''): Omit<WebsiteInfo, 'images' | 'logo' | 'screenshot' | 'recording'> & { imageUrls: string[]; logoUrls: string[] } {
  const abs = (u: string) => {
    try {
      return new URL(decode(u), baseUrl).toString();
    } catch {
      return null;
    }
  };
  const title = meta(html, 'og:title') || decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '');
  const description = meta(html, 'og:description') || meta(html, 'description');
  const headings = [...html.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/gi)].map((m) => stripTags(m[1]!)).filter((t) => t.length > 2 && t.length < 140).slice(0, 12);
  const paragraphs = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => stripTags(m[1]!)).filter((t) => t.length > 30 && t.length < 600).slice(0, 12);
  const language = /<html[^>]*\blang=["']([a-zA-Z-]+)["']/i.exec(html)?.[1]?.slice(0, 2).toLowerCase() ?? null;

  const allCss = css + [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
  const colorCounts = new Map<string, number>();
  const theme = meta(html, 'theme-color');
  if (/^#[0-9a-f]{6}$/i.test(theme)) colorCounts.set(theme.toUpperCase(), 50);
  for (const m of allCss.matchAll(/--[\w-]*(?:primary|brand|accent|main|secondary)[\w-]*\s*:\s*(#[0-9a-fA-F]{6})\b/g)) colorCounts.set(m[1]!.toUpperCase(), (colorCounts.get(m[1]!.toUpperCase()) ?? 0) + 20);
  for (const m of allCss.matchAll(/(?:background(?:-color)?|color|border-color)\s*:\s*(#[0-9a-fA-F]{6})\b/g)) colorCounts.set(m[1]!.toUpperCase(), (colorCounts.get(m[1]!.toUpperCase()) ?? 0) + 1);
  const isGrey = (h: string) => {
    const r = parseInt(h.slice(1, 3), 16);
    const g = parseInt(h.slice(3, 5), 16);
    const b = parseInt(h.slice(5, 7), 16);
    return Math.max(r, g, b) - Math.min(r, g, b) < 24;
  };
  const colors = [...colorCounts.entries()].filter(([c]) => !isGrey(c)).sort((a, b) => b[1] - a[1]).map(([c]) => c).slice(0, 5);
  const fonts = [...new Set([...allCss.matchAll(/font-family\s*:\s*["']?([^;,"'}]+)/g)].map((m) => m[1]!.trim()).filter((f) => !/^(var\(|inherit|initial|sans-serif|serif|monospace|system-ui|-apple-system)/i.test(f)))].slice(0, 3);

  const imageUrls: string[] = [];
  const og = meta(html, 'og:image');
  if (og) imageUrls.push(abs(og) ?? '');
  for (const m of html.matchAll(/<img[^>]+>/gi)) {
    const tag = m[0];
    const src = /\b(?:data-src|src)=["']([^"']+)["']/i.exec(tag)?.[1];
    const srcset = /\bsrcset=["']([^"']+)["']/i.exec(tag)?.[1];
    const best = srcset ? srcset.split(',').map((s) => s.trim().split(/\s+/)[0]!).pop() : src;
    if (!best || best.startsWith('data:')) continue;
    if (/logo|icon|sprite|avatar|pixel|spacer|badge|flag/i.test(tag)) continue;
    const w = Number(/\bwidth=["']?(\d+)/i.exec(tag)?.[1] ?? 0);
    if (w > 0 && w < 200) continue;
    const u = abs(best);
    if (u && !/\.svg(\?|$)/i.test(u)) imageUrls.push(u);
  }
  const logoUrls: string[] = [];
  for (const m of html.matchAll(/<img[^>]+>/gi)) {
    if (!/logo/i.test(m[0])) continue;
    const src = /\bsrc=["']([^"']+)["']/i.exec(m[0])?.[1];
    if (src && !src.startsWith('data:')) logoUrls.push(abs(src) ?? '');
  }
  for (const m of html.matchAll(/<link[^>]+rel=["'](?:apple-touch-icon|icon)["'][^>]*>/gi)) {
    const href = /href=["']([^"']+)["']/i.exec(m[0])?.[1];
    if (href) logoUrls.push(abs(href) ?? '');
  }
  return {
    url: baseUrl,
    title,
    description,
    headings,
    paragraphs,
    language,
    colors,
    fonts,
    imageUrls: [...new Set(imageUrls.filter(Boolean))].slice(0, 12),
    logoUrls: [...new Set(logoUrls.filter(Boolean))].slice(0, 3),
  };
}

async function fetchText(url: string, timeoutMs = 20_000): Promise<{ text: string; finalUrl: string }> {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,text/css,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return { text: await res.text(), finalUrl: res.url };
}

async function download(url: string, dir: string, i: number, minBytes = 4000): Promise<string | null> {
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < minBytes || buf.length > 25 * 1024 * 1024) return null;
    const file = join(dir, `img-${i}`);
    writeFileSync(file, buf);
    return file;
  } catch {
    return null;
  }
}

/**
 * Records a smooth scroll through the page on a phone-sized viewport (real page, real content),
 * using screenshots at a steady rate — no clicks, no form submissions.
 */
async function recordScroll(url: string, seconds = 7): Promise<Asset | null> {
  const browser = await sharedBrowser();
  const context = await browser.newContext({ viewport: { width: 430, height: 860 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  // Never send data to the site.
  await context.route('**/*', (route) => (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method()) ? route.fallback() : route.abort('blockedbyclient')));
  const page = await context.newPage();
  const work = mkdtempSync(join(tmpdir(), 'reels-rec-'));
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
    await page.evaluate(async () => (await document.fonts.ready, true));
    // Hide common cookie banners so the product is visible.
    await page.addStyleTag({ content: '[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],#onetrust-banner-sdk,.cc-window{display:none!important}' }).catch(() => undefined);
    const scrollMax = await page.evaluate(() => Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, innerHeight * 4)));
    const fps = 15;
    const frames = Math.round(seconds * fps);
    for (let i = 0; i < frames; i++) {
      const t = i / (frames - 1);
      const eased = t < 0.15 ? 0 : t > 0.9 ? 1 : (t - 0.15) / 0.75;
      const y = Math.round(scrollMax * (eased < 0.5 ? 2 * eased * eased : 1 - Math.pow(-2 * eased + 2, 2) / 2));
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await page.screenshot({ path: join(work, `f${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 88 });
    }
    const list = join(work, 'frames.txt');
    writeFileSync(list, Array.from({ length: frames }, (_, i) => `file '${toPosix(join(work, `f${String(i).padStart(4, '0')}.jpg`))}'\nduration ${(1 / fps).toFixed(4)}`).join('\n') + `\nfile '${toPosix(join(work, `f${String(frames - 1).padStart(4, '0')}.jpg`))}'\n`);
    const id = newAssetId();
    const dir = assetDir(id);
    const out = join(dir, 'media.mp4');
    await ffmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', list, '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', '30', '-movflags', '+faststart', out]);
    const thumb = join(dir, 'thumb.jpg');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: thumb, type: 'jpeg', quality: 80 });
    return saveAsset({ id, kind: 'video', name: 'website-recording.mp4', file: out, thumb, width: 860, height: 1720, durationSeconds: seconds, hasAlpha: false, palette: [], source: 'recording', origin: url, createdAt: new Date().toISOString() });
  } catch (e) {
    log('warn', 'website recording failed', e);
    return null;
  } finally {
    await context.close();
    rmSync(work, { recursive: true, force: true });
  }
}

async function screenshotAsset(url: string): Promise<Asset | null> {
  const browser = await sharedBrowser();
  const page = await browser.newPage({ viewport: { width: 430, height: 860 }, deviceScaleFactor: 2 });
  const work = mkdtempSync(join(tmpdir(), 'reels-shot-'));
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
    const file = join(work, 'screenshot.png');
    await page.screenshot({ path: file });
    return await importImage(file, 'website', url, 'png');
  } catch (e) {
    log('warn', 'screenshot failed', e);
    return null;
  } finally {
    await page.close();
    rmSync(work, { recursive: true, force: true });
  }
}

/** Reads a website: texts, colours, fonts, images, logo, a screenshot and a scroll recording. */
export async function analyzeWebsite(input: string, opts: { record?: boolean; maxImages?: number } = {}): Promise<WebsiteInfo> {
  const url = normalizeUrl(input);
  const { text: html, finalUrl } = await fetchText(url);
  const cssUrls = [...html.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]*>/gi)].map((m) => /href=["']([^"']+)["']/i.exec(m[0])?.[1]).filter(Boolean).slice(0, 3) as string[];
  let css = '';
  for (const c of cssUrls) {
    try {
      css += (await fetchText(new URL(c, finalUrl).toString(), 10_000)).text.slice(0, 2_000_000);
    } catch {
      // stylesheets are optional
    }
  }
  const info = analyzeHtml(html, finalUrl, css);
  const work = mkdtempSync(join(tmpdir(), 'reels-web-'));
  try {
    const files: string[] = [];
    for (const [i, u] of info.imageUrls.entries()) {
      if (files.length >= (opts.maxImages ?? 8)) break;
      const f = await download(u, work, i);
      if (f) files.push(f);
    }
    const imported = await importFiles(files, 'website');
    const images = imported.assets.filter((a) => (a.width ?? 0) >= 300 && (a.height ?? 0) >= 300);
    let logo: Asset | null = null;
    for (const [i, u] of info.logoUrls.entries()) {
      // Logos are often tiny files (SVG, small PNG).
      const f = await download(u, work, 100 + i, 100);
      if (!f) continue;
      const r = await importFiles([f], 'website');
      if (r.assets[0]) {
        logo = r.assets[0];
        break;
      }
    }
    const screenshot = await screenshotAsset(finalUrl);
    const recording = opts.record === false ? null : await recordScroll(finalUrl);
    const { imageUrls: _i, logoUrls: _l, ...rest } = info;
    return { ...rest, images, logo, screenshot, recording };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
