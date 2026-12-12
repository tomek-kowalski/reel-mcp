import { writeFileSync } from 'node:fs';
import { ffmpeg } from './ffmpeg.ts';
import { decodePng, imageStats, type ImageStats, type RgbaImage } from './png.ts';

export interface AudioStats {
  peak: number;
  peakDb: number;
  rmsDb: number;
  clippedSamples: number;
  clippedRatio: number;
  durationSeconds: number;
  integratedLufs: number | null;
  truePeakDb: number | null;
}

export function toDb(v: number): number {
  return v <= 0 ? -Infinity : 20 * Math.log10(v);
}

/** Parses a 16-bit PCM WAV buffer (as produced by ffmpeg -f wav). */
export function parseWav(buf: Buffer): { sampleRate: number; channels: number; samples: Int16Array } {
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WAVE') throw new Error('Not a WAV stream');
  let pos = 12;
  let sampleRate = 0;
  let channels = 0;
  let bits = 0;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('latin1', pos, pos + 4);
    let size = buf.readUInt32LE(pos + 4);
    if (id === 'fmt ') {
      channels = buf.readUInt16LE(pos + 10);
      sampleRate = buf.readUInt32LE(pos + 12);
      bits = buf.readUInt16LE(pos + 22);
    } else if (id === 'data') {
      // ffmpeg writes 0xFFFFFFFF sizes when streaming to a pipe.
      if (size === 0xffffffff || pos + 8 + size > buf.length) size = buf.length - pos - 8;
      if (bits !== 16) throw new Error(`Expected 16-bit PCM, got ${bits}-bit`);
      const data = buf.subarray(pos + 8, pos + 8 + (size - (size % 2)));
      const samples = new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
      return { sampleRate, channels, samples };
    }
    pos += 8 + size + (size % 2);
  }
  throw new Error('WAV stream has no data chunk');
}

export function pcmStats(samples: Int16Array): { peak: number; rms: number; clipped: number } {
  let peak = 0;
  let sumSq = 0;
  let clipped = 0;
  for (const s of samples) {
    const v = Math.abs(s) / 32768;
    if (v > peak) peak = v;
    sumSq += v * v;
    if (s >= 32767 || s <= -32768) clipped++;
  }
  return { peak, rms: samples.length ? Math.sqrt(sumSq / samples.length) : 0, clipped };
}

/** Decodes the first audio stream and measures peak, RMS, clipping and EBU R128 loudness. */
export async function analyzeAudio(file: string): Promise<AudioStats> {
  const wav = await ffmpeg(['-i', file, '-vn', '-ac', '2', '-ar', '48000', '-acodec', 'pcm_s16le', '-f', 'wav', '-'], 300_000);
  const { samples, sampleRate, channels } = parseWav(wav.stdout);
  const s = pcmStats(samples);
  let integratedLufs: number | null = null;
  let truePeakDb: number | null = null;
  try {
    const ln = await ffmpeg(['-i', file, '-vn', '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], 300_000);
    const json = /\{[\s\S]*?"input_i"[\s\S]*?\}/.exec(ln.stderr);
    if (json) {
      const parsed = JSON.parse(json[0]) as Record<string, string>;
      const i = Number(parsed.input_i);
      const tp = Number(parsed.input_tp);
      integratedLufs = Number.isFinite(i) ? i : null;
      truePeakDb = Number.isFinite(tp) ? tp : null;
    }
  } catch {
    // loudnorm unavailable in this FFmpeg build; PCM statistics are still reported.
  }
  return {
    peak: s.peak,
    peakDb: toDb(s.peak),
    rmsDb: toDb(s.rms),
    clippedSamples: s.clipped,
    clippedRatio: samples.length ? s.clipped / samples.length : 0,
    durationSeconds: samples.length / channels / sampleRate,
    integratedLufs,
    truePeakDb,
  };
}

/** Gain (dB) that moves the measured loudness to the target, limited so peaks stay below -1 dBFS. */
export function normalizationGainDb(stats: Pick<AudioStats, 'integratedLufs' | 'rmsDb' | 'peakDb' | 'truePeakDb'>, targetLufs: number): number {
  const loudness = stats.integratedLufs ?? stats.rmsDb; // RMS is a rough fallback when loudnorm is unavailable
  if (!Number.isFinite(loudness)) return 0;
  let gain = targetLufs - loudness;
  const peak = stats.truePeakDb ?? stats.peakDb;
  if (Number.isFinite(peak) && peak + gain > -1) gain = -1 - peak;
  return Math.round(Math.max(-30, Math.min(30, gain)) * 10) / 10;
}

/** Splits a stream of concatenated PNG files. */
export function splitPngStream(buf: Buffer): Buffer[] {
  const out: Buffer[] = [];
  const iend = Buffer.from('IEND', 'latin1');
  let start = 0;
  while (start < buf.length) {
    const idx = buf.indexOf(iend, start);
    if (idx === -1) break;
    const end = idx + 8; // "IEND" + CRC
    out.push(buf.subarray(start, end));
    start = end;
  }
  return out;
}

/** Extracts one frame as an RGBA image, scaled to `width` (keeps aspect). */
export async function frameAt(file: string, seconds: number, width = 270): Promise<RgbaImage> {
  const r = await ffmpeg(['-ss', seconds.toFixed(3), '-i', file, '-frames:v', '1', '-vf', `scale=${width}:-2`, '-f', 'image2pipe', '-c:v', 'png', '-']);
  const pngs = splitPngStream(r.stdout);
  if (pngs.length === 0) throw new Error(`No frame at ${seconds}s in ${file}`);
  return decodePng(pngs[0]!);
}

/** Writes a full-resolution frame to a PNG file. */
export async function extractFrameFile(file: string, seconds: number, outFile: string, width?: number): Promise<void> {
  const args = ['-y', '-ss', seconds.toFixed(3), '-i', file, '-frames:v', '1'];
  if (width) args.push('-vf', `scale=${width}:-2`);
  const r = await ffmpeg([...args, '-f', 'image2pipe', '-c:v', 'png', '-']);
  const pngs = splitPngStream(r.stdout);
  if (pngs.length === 0) throw new Error(`No frame at ${seconds}s in ${file}`);
  writeFileSync(outFile, pngs[0]!);
}

export interface FrameSample extends ImageStats {
  time: number;
}

/** Samples small frames at `samplesPerSecond` and returns luminance statistics per frame. */
export async function scanFrames(file: string, samplesPerSecond = 2, width = 54): Promise<FrameSample[]> {
  const r = await ffmpeg(['-i', file, '-an', '-r', String(samplesPerSecond), '-vf', `scale=${width}:-2`, '-f', 'image2pipe', '-c:v', 'png', '-'], 600_000);
  return splitPngStream(r.stdout).map((png, i) => ({ time: i / samplesPerSecond, ...imageStats(decodePng(png)) }));
}

export interface BlackSegment {
  start: number;
  end: number;
}

/** Groups consecutive near-black samples (mean luma below threshold and low variance). */
export function findBlackSegments(samples: FrameSample[], samplesPerSecond: number, minSeconds = 0.5): BlackSegment[] {
  const segments: BlackSegment[] = [];
  let start: number | null = null;
  const isBlack = (s: FrameSample) => s.meanLuma < 12 && s.darkRatio > 0.98;
  samples.forEach((s, i) => {
    if (isBlack(s)) start ??= s.time;
    if ((!isBlack(s) || i === samples.length - 1) && start !== null) {
      const end = isBlack(s) ? s.time + 1 / samplesPerSecond : s.time;
      if (end - start >= minSeconds) segments.push({ start, end });
      start = null;
    }
  });
  return segments;
}
