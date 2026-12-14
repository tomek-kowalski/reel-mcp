import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { sharedBrowser } from '../deps/browser.ts';
import { log } from '../deps/logger.ts';
import { ffmpeg, ffprobe, parseRate, requireBinary, runBinary } from '../validation/ffmpeg.ts';
import { extractFrameFile } from '../validation/media-analysis.ts';
import { decodePng } from '../validation/png.ts';
import { detectType } from './detect.ts';
import { analyzeVideo } from './video-analysis.ts';
import { assetDir, newAssetId, saveAsset } from './store.ts';
import type { AssetCorrection } from './types.ts';
import type { Asset } from './types.ts';

export const MAX_IMAGE_SIDE = 2160;
export const MAX_VIDEO_SECONDS = 300;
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
  /** Scaled down from a larger original. */
  resized: boolean;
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
          resized: scale < 1,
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
  const corrections: AssetCorrection[] = [];
  if (img.resized) corrections.push('image-resized');
  if (!['jpeg', 'png'].includes(format)) corrections.push('image-converted');
  return saveAsset({ id, kind: 'image', name: basename(file), file: out, thumb, width: img.width, height: img.height, durationSeconds: null, hasAlpha: img.hasAlpha, palette: img.palette, source, origin, corrections, createdAt: new Date().toISOString() });
}

const HDR_TRANSFERS = new Set(['smpte2084', 'arib-std-b67']);

/** Variable frame rate: frame-to-frame time steps in the first 10 s differ noticeably. */
export async function hasVariableFrameRate(file: string): Promise<boolean> {
  const r = await runBinary(requireBinary('ffprobe'), ['-v', 'error', '-select_streams', 'v:0', '-read_intervals', '%+10', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file], { timeoutMs: 60_000 });
  const times = r.stdout.toString('utf8').split(/\r?\n/).map(Number).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (times.length < 6) return false;
  const steps = times.slice(1).map((t, i) => t - times[i]!).filter((d) => d > 0);
  const min = Math.min(...steps);
  const max = Math.max(...steps);
  return max > min * 1.5 && max - min > 0.01;
}

/**
 * Imports a video: inspects it (codecs, rotation, frame rate, HDR), uses the original file directly
 * when it is already browser-friendly (never modified, never copied), otherwise makes a normalized
 * H.264 copy, then analyses the footage and extracts representative frames.
 */
async function importVideo(file: string, source: Asset['source'], origin: string): Promise<Asset> {
  const id = newAssetId();
  const dir = assetDir(id);
  const probe = await ffprobe(file);
  const v = probe.streams.find((s) => s.codec_type === 'video');
  if (!v) throw new Error('no video stream');
  const a = probe.streams.find((s) => s.codec_type === 'audio');
  const duration = Number(probe.format.duration ?? v.duration ?? 0);
  const sideRotation = v.side_data_list?.find((d) => typeof d.rotation === 'number')?.rotation as number | undefined;
  const rotation = Math.round(sideRotation ?? Number(v.tags?.rotate ?? 0)) % 360;
  const rFps = parseRate(v.r_frame_rate) ?? 30;
  const avgFps = parseRate(v.avg_frame_rate) ?? rFps;
  const vfr = Math.abs(rFps - avgFps) > 0.5 || (await hasVariableFrameRate(file));
  const transfer = (v as { color_transfer?: string }).color_transfer ?? null;
  const hdr = transfer !== null && HDR_TRANSFERS.has(transfer);
  const longSide = Math.max(v.width ?? 0, v.height ?? 0);
  const container = probe.format.format_name;
  const audioOk = !a || a.codec_name === 'aac' || a.codec_name === 'mp3';
  const compatible = v.codec_name === 'h264' && v.pix_fmt === 'yuv420p' && longSide <= 1920 && rotation === 0 && !vfr && !hdr && /mp4|mov/.test(container) && duration <= MAX_VIDEO_SECONDS && audioOk;
  let out = file;
  if (!compatible) {
    out = join(dir, 'media.mp4');
    const filters: string[] = [];
    if (hdr) filters.push('zscale=t=linear:npl=100', 'format=gbrpf32le', 'zscale=p=bt709', 'tonemap=hable', 'zscale=t=bt709:m=bt709:r=tv');
    // Rotation is applied automatically by FFmpeg (autorotate); then limit size and use even dimensions.
    filters.push(`scale='if(gt(iw,ih),min(1920,iw),-2)':'if(gt(iw,ih),-2,min(1920,ih))'`, 'scale=trunc(iw/2)*2:trunc(ih/2)*2', 'format=yuv420p');
    const fps = Math.min(60, Math.max(24, Math.round(avgFps)));
    await ffmpeg(['-y', '-i', file, '-t', String(MAX_VIDEO_SECONDS), '-vf', filters.join(','), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-r', String(fps), ...(a ? ['-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2'] : ['-an']), '-movflags', '+faststart', out], 1_800_000);
  }
  const p2 = await ffprobe(out);
  const v2 = p2.streams.find((s) => s.codec_type === 'video')!;
  const hasAudio = p2.streams.some((s) => s.codec_type === 'audio');
  const dur2 = Number(p2.format.duration ?? 0);
  const { samples: _samples, ...analysis } = await analyzeVideo(out, dur2, hasAudio);
  // Representative frames: best moment plus the start of each candidate fragment.
  // Round down and stay clear of the very last frame (seeking past it yields no image).
  const times = [...new Set([analysis.bestFrameTime, ...analysis.segments.map((s) => s.start + 0.4)].map((t) => Math.max(0, Math.floor(Math.min(dur2 - 0.25, t) * 10) / 10)))].slice(0, 4);
  const keyframes: Array<{ t: number; file: string }> = [];
  for (const [i, t] of times.entries()) {
    const png = join(dir, `key-${i}.png`);
    await extractFrameFile(out, t, png, 640);
    const img = await processImage(readFileSync(png), 'image/png', 640);
    const jpg = join(dir, `key-${i}.jpg`);
    writeFileSync(jpg, Buffer.from(img.data, 'base64'));
    rmSync(png, { force: true });
    keyframes.push({ t, file: jpg });
  }
  const thumbImg = await processImage(readFileSync(keyframes[0]!.file), 'image/jpeg', 480);
  const thumb = join(dir, 'thumb.jpg');
  writeFileSync(thumb, Buffer.from(thumbImg.thumb, 'base64'));
  return saveAsset({
    id,
    kind: 'video',
    name: basename(file),
    file: out,
    thumb,
    width: v2.width ?? null,
    height: v2.height ?? null,
    durationSeconds: dur2 || null,
    hasAlpha: false,
    palette: thumbImg.palette,
    source,
    origin,
    corrections: compatible ? [] : ['video-converted'],
    createdAt: new Date().toISOString(),
    video: { container, codec: v.codec_name ?? 'unknown', audioCodec: a?.codec_name ?? null, fps: Math.round(avgFps * 100) / 100, variableFrameRate: vfr, rotation, hdr, colorTransfer: transfer, normalized: !compatible, analysis, keyframes },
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
