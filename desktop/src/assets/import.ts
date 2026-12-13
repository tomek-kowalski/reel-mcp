import { copyFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { sharedBrowser } from '../deps/browser.ts';
import { log } from '../deps/logger.ts';
import { ffmpeg, ffprobe, parseRate } from '../validation/ffmpeg.ts';
import { extractFrameFile } from '../validation/media-analysis.ts';
import { decodePng } from '../validation/png.ts';
import { detectType } from './detect.ts';
import { assetDir, newAssetId, saveAsset } from './store.ts';
import type { Asset } from './types.ts';

export const MAX_IMAGE_SIDE = 2160;
export const MAX_VIDEO_SECONDS = 60;
export const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024;

export interface ImportProblem {
  file: string;
  reason: 'missing' | 'empty' | 'too-large' | 'unsupported' | 'heic' | 'unreadable';
}

export interface ImportResult {
  assets: Asset[];
  problems: ImportProblem[];
}

interface ProcessedImage {
  data: string; // base64 without prefix
  mime: 'image/jpeg' | 'image/png';
  width: number;
  height: number;
  hasAlpha: boolean;
  palette: string[];
  thumb: string; // base64 JPEG
}

/**
 * Decodes any browser-readable image (JPEG, PNG, WebP, GIF, BMP, AVIF, SVG, ICO), applies EXIF
 * orientation, scales it down to MAX_IMAGE_SIDE, detects transparency and dominant colours.
 */
async function processImage(bytes: Buffer, mime: string, maxSide = MAX_IMAGE_SIDE): Promise<ProcessedImage> {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  try {
    return await page.evaluate(
      async ({ b64, mime, maxSide }) => {
        const blob = await (await fetch(`data:${mime};base64,${b64}`)).blob();
        let bitmap: ImageBitmap;
        try {
          bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
        } catch {
          // SVG and some formats need an <img> element first.
          const url = URL.createObjectURL(blob);
          const img = new Image();
          img.src = url;
          await img.decode();
          const w = img.naturalWidth || 1024;
          const h = img.naturalHeight || 1024;
          const c = new OffscreenCanvas(w, h);
          c.getContext('2d')!.drawImage(img, 0, 0, w, h);
          bitmap = c.transferToImageBitmap();
          URL.revokeObjectURL(url);
        }
        const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
        const w = Math.max(1, Math.round(bitmap.width * scale));
        const h = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = new OffscreenCanvas(w, h);
        const ctx = canvas.getContext('2d')!;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, w, h);
        // Transparency and palette from a small sample.
        const sw = 48;
        const sh = Math.max(1, Math.round((48 * h) / w));
        const sample = new OffscreenCanvas(sw, sh);
        const sctx = sample.getContext('2d')!;
        sctx.drawImage(canvas, 0, 0, sw, sh);
        const px = sctx.getImageData(0, 0, sw, sh).data;
        let transparent = 0;
        const buckets = new Map<string, { n: number; r: number; g: number; b: number; sat: number }>();
        for (let i = 0; i < px.length; i += 4) {
          const a = px[i + 3]!;
          if (a < 250) transparent++;
          if (a < 128) continue;
          const r = px[i]!;
          const g = px[i + 1]!;
          const b = px[i + 2]!;
          const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0, sat: 0 };
          e.n++;
          e.r += r;
          e.g += g;
          e.b += b;
          e.sat += sat;
          buckets.set(key, e);
        }
        const hex = (v: number) => Math.round(v).toString(16).padStart(2, '0');
        const palette = [...buckets.values()]
          .sort((a, b) => b.n * (0.4 + b.sat / b.n) - a.n * (0.4 + a.sat / a.n))
          .slice(0, 5)
          .map((e) => `#${hex(e.r / e.n)}${hex(e.g / e.n)}${hex(e.b / e.n)}`);
        const hasAlpha = transparent > (px.length / 4) * 0.02;
        const toB64 = async (c: OffscreenCanvas, type: string, quality?: number) => {
          const out = await c.convertToBlob({ type, quality });
          const buf = new Uint8Array(await out.arrayBuffer());
          let s = '';
          for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          return btoa(s);
        };
        const tw = Math.min(480, w);
        const th = Math.max(1, Math.round((tw * h) / w));
        const thumb = new OffscreenCanvas(tw, th);
        const tctx = thumb.getContext('2d')!;
        tctx.fillStyle = '#ffffff';
        if (hasAlpha) tctx.fillRect(0, 0, tw, th);
        tctx.drawImage(canvas, 0, 0, tw, th);
        return {
          data: await toB64(canvas, hasAlpha ? 'image/png' : 'image/jpeg', 0.92),
          mime: (hasAlpha ? 'image/png' : 'image/jpeg') as 'image/png' | 'image/jpeg',
          width: w,
          height: h,
          hasAlpha,
          palette,
          thumb: await toB64(thumb, 'image/jpeg', 0.82),
        };
      },
      { b64: bytes.toString('base64'), mime, maxSide },
    );
  } finally {
    await page.close();
  }
}

const MIME: Record<string, string> = { jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon', tiff: 'image/tiff' };

export async function importImage(file: string, source: Asset['source'], origin: string, format: string): Promise<Asset> {
  const id = newAssetId();
  const dir = assetDir(id);
  const img = await processImage(readFileSync(file), MIME[format] ?? 'image/png');
  const out = join(dir, img.hasAlpha ? 'media.png' : 'media.jpg');
  writeFileSync(out, Buffer.from(img.data, 'base64'));
  const thumb = join(dir, 'thumb.jpg');
  writeFileSync(thumb, Buffer.from(img.thumb, 'base64'));
  return saveAsset({ id, kind: 'image', name: basename(file), file: out, thumb, width: img.width, height: img.height, durationSeconds: null, hasAlpha: img.hasAlpha, palette: img.palette, source, origin, createdAt: new Date().toISOString() });
}

async function importVideo(file: string, source: Asset['source'], origin: string): Promise<Asset> {
  const id = newAssetId();
  const dir = assetDir(id);
  const probe = await ffprobe(file);
  const v = probe.streams.find((s) => s.codec_type === 'video');
  if (!v) throw new Error('no video stream');
  const duration = Number(probe.format.duration ?? v.duration ?? 0);
  const rotated = v.side_data_list?.some((d) => typeof d.rotation === 'number' && d.rotation !== 0) ?? false;
  const longSide = Math.max(v.width ?? 0, v.height ?? 0);
  const fps = parseRate(v.avg_frame_rate) ?? 30;
  const out = join(dir, 'media.mp4');
  const canCopy = v.codec_name === 'h264' && v.pix_fmt === 'yuv420p' && longSide <= 1920 && !rotated && duration <= MAX_VIDEO_SECONDS && /mp4|mov/.test(probe.format.format_name);
  if (canCopy) copyFileSync(file, out);
  else {
    // Re-encode to a browser-friendly H.264 file: upright, ≤1920 px, ≤60 s, ≤60 fps.
    const scale = longSide > 1920 ? ['-vf', (v.width ?? 0) >= (v.height ?? 0) ? 'scale=1920:-2' : 'scale=-2:1920'] : ['-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2'];
    await ffmpeg(['-y', '-i', file, '-t', String(MAX_VIDEO_SECONDS), ...scale, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(Math.min(60, Math.round(fps))), '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out]);
  }
  const p2 = await ffprobe(out);
  const v2 = p2.streams.find((s) => s.codec_type === 'video')!;
  const thumbPng = join(dir, 'thumb.png');
  await extractFrameFile(out, Math.min(1, Number(p2.format.duration ?? 1) / 2), thumbPng, 480);
  const img = await processImage(readFileSync(thumbPng), 'image/png', 480);
  const thumb = join(dir, 'thumb.jpg');
  writeFileSync(thumb, Buffer.from(img.thumb, 'base64'));
  return saveAsset({
    id,
    kind: 'video',
    name: basename(file),
    file: out,
    thumb,
    width: v2.width ?? null,
    height: v2.height ?? null,
    durationSeconds: Number(p2.format.duration ?? 0) || null,
    hasAlpha: false,
    palette: img.palette,
    source,
    origin,
    createdAt: new Date().toISOString(),
  });
}

async function importAudio(file: string, source: Asset['source'], origin: string): Promise<Asset> {
  const id = newAssetId();
  const dir = assetDir(id);
  const out = join(dir, 'media.m4a');
  await ffmpeg(['-y', '-i', file, '-vn', '-t', '300', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-f', 'mp4', out]);
  const p = await ffprobe(out);
  return saveAsset({ id, kind: 'audio', name: basename(file), file: out, thumb: null, width: null, height: null, durationSeconds: Number(p.format.duration ?? 0) || null, hasAlpha: false, palette: [], source, origin, license: 'Provided by the user', createdAt: new Date().toISOString() });
}

/** Imports user files: checks, converts and resizes them. Never throws for a single bad file. */
export async function importFiles(paths: string[], source: Asset['source'] = 'user'): Promise<ImportResult> {
  const assets: Asset[] = [];
  const problems: ImportProblem[] = [];
  for (const file of paths) {
    try {
      if (!existsSync(file)) {
        problems.push({ file, reason: 'missing' });
        continue;
      }
      const size = statSync(file).size;
      if (size === 0) {
        problems.push({ file, reason: 'empty' });
        continue;
      }
      if (size > MAX_FILE_BYTES) {
        problems.push({ file, reason: 'too-large' });
        continue;
      }
      const t = detectType(file);
      if (t.kind === 'unknown') problems.push({ file, reason: 'unsupported' });
      else if ('unsupported' in t) problems.push({ file, reason: 'heic' });
      else if (t.kind === 'image') assets.push(await importImage(file, source, basename(file), t.format));
      else if (t.kind === 'video') assets.push(await importVideo(file, source, basename(file)));
      else assets.push(await importAudio(file, source, basename(file)));
    } catch (e) {
      log('warn', `import failed for ${file}`, e);
      problems.push({ file, reason: 'unreadable' });
    }
  }
  return { assets, problems };
}

/** For tests and logos: the decoded size of a PNG thumbnail. */
export function pngSize(file: string): { width: number; height: number } {
  const img = decodePng(readFileSync(file));
  return { width: img.width, height: img.height };
}
