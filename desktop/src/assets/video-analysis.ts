import { ffmpeg } from '../validation/ffmpeg.ts';
import { splitPngStream } from '../validation/media-analysis.ts';
import { decodePng, type RgbaImage } from '../validation/png.ts';

/**
 * Technical analysis of a clip (no semantic understanding): motion, sharpness, brightness and
 * subject position from sampled frames, plus silence from the audio track. Claude additionally sees
 * representative frames (with timestamps) to judge the content itself.
 */
export interface FrameMetrics {
  t: number;
  brightness: number; // 0..255
  sharpness: number; // mean gradient magnitude
  motion: number; // mean abs difference to the previous sample
  /** Horizontal / vertical centre of visual detail (0..1). */
  cx: number;
  cy: number;
}

export interface Segment {
  start: number;
  end: number;
  score: number;
}

export interface VideoAnalysis {
  durationSeconds: number;
  samples: FrameMetrics[];
  silences: Array<{ start: number; end: number }>;
  /** Share of the clip with sound above the silence threshold (0..1). */
  soundRatio: number;
  hasAudio: boolean;
  /** Where the detail sits, for cropping wide shots (0..1). */
  focusX: number;
  focusY: number;
  /** Ranges to avoid: black, frozen. */
  unusable: Array<{ start: number; end: number; reason: 'black' | 'frozen' }>;
  /** Best-looking moment for a cover or still. */
  bestFrameTime: number;
  /** Ranked candidate fragments (non-overlapping). */
  segments: Segment[];
}

const SAMPLE_FPS = 2;
const SAMPLE_WIDTH = 96;

export function frameMetrics(img: RgbaImage, prev: RgbaImage | null, t: number): FrameMetrics {
  const { width: w, height: h, data } = img;
  const luma = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) luma[i] = 0.2126 * data[i * 4]! + 0.7152 * data[i * 4 + 1]! + 0.0722 * data[i * 4 + 2]!;
  let sum = 0;
  let grad = 0;
  let gx = 0;
  let gy = 0;
  let gw = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = luma[y * w + x]!;
      sum += v;
      if (x + 1 < w && y + 1 < h) {
        const g = Math.abs(v - luma[y * w + x + 1]!) + Math.abs(v - luma[(y + 1) * w + x]!);
        grad += g;
        gx += g * x;
        gy += g * y;
        gw += g;
      }
    }
  }
  let motion = 0;
  if (prev && prev.width === w && prev.height === h) {
    for (let i = 0; i < w * h; i++) {
      const pv = 0.2126 * prev.data[i * 4]! + 0.7152 * prev.data[i * 4 + 1]! + 0.0722 * prev.data[i * 4 + 2]!;
      motion += Math.abs(luma[i]! - pv);
    }
    motion /= w * h;
  }
  return { t, brightness: sum / (w * h), sharpness: grad / (w * h), motion, cx: gw > 0 ? gx / gw / (w - 1) : 0.5, cy: gw > 0 ? gy / gw / (h - 1) : 0.5 };
}

/** Parses ffmpeg silencedetect output. */
export function parseSilences(stderr: string, duration: number): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = [];
  let start: number | null = null;
  for (const line of stderr.split('\n')) {
    const s = /silence_start: (-?[\d.]+)/.exec(line);
    if (s) start = Math.max(0, Number(s[1]));
    const e = /silence_end: ([\d.]+)/.exec(line);
    if (e && start !== null) {
      out.push({ start, end: Number(e[1]) });
      start = null;
    }
  }
  if (start !== null) out.push({ start, end: duration });
  return out;
}

const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;

/** Scores sliding windows and returns the best non-overlapping fragments of `length` seconds. */
export function pickSegments(a: Pick<VideoAnalysis, 'samples' | 'durationSeconds' | 'unusable' | 'silences' | 'hasAudio'>, length: number, max = 4, preferSound = false): Segment[] {
  const len = Math.min(length, a.durationSeconds);
  if (a.samples.length === 0 || len <= 0) return [{ start: 0, end: len, score: 0 }];
  const maxMotion = Math.max(1, ...a.samples.map((s) => s.motion));
  const maxSharp = Math.max(1, ...a.samples.map((s) => s.sharpness));
  const sampleScore = (s: FrameMetrics) => {
    const exposure = 1 - Math.min(1, Math.abs(s.brightness - 125) / 125);
    // Moderate motion is good; extreme motion (shaky/blurred) less so.
    const m = s.motion / maxMotion;
    const motionScore = m < 0.7 ? m / 0.7 : 1 - (m - 0.7);
    return 0.4 * motionScore + 0.35 * (s.sharpness / maxSharp) + 0.25 * exposure;
  };
  const candidates: Segment[] = [];
  const step = 0.5;
  for (let start = 0; start + len <= a.durationSeconds + 1e-6; start += step) {
    const win = { start, end: start + len };
    if (a.unusable.some((u) => overlaps(u, win))) continue;
    const inside = a.samples.filter((s) => s.t >= win.start && s.t < win.end);
    if (inside.length === 0) continue;
    let score = inside.reduce((acc, s) => acc + sampleScore(s), 0) / inside.length;
    if (preferSound && a.hasAudio) {
      const silent = a.silences.reduce((acc, s) => acc + Math.max(0, Math.min(s.end, win.end) - Math.max(s.start, win.start)), 0);
      score += 0.3 * (1 - silent / len);
    }
    // Slight preference for footage after the first second (people often start recording early).
    if (start < 0.5 && a.durationSeconds > len + 2) score -= 0.05;
    candidates.push({ start: Math.round(start * 100) / 100, end: Math.round(win.end * 100) / 100, score: Math.round(score * 1000) / 1000 });
  }
  if (candidates.length === 0) return [{ start: 0, end: len, score: 0 }];
  const chosen: Segment[] = [];
  for (const c of candidates.sort((x, y) => y.score - x.score)) {
    if (chosen.length >= max) break;
    if (!chosen.some((ch) => overlaps(ch, c))) chosen.push(c);
  }
  return chosen;
}

export function findUnusable(samples: FrameMetrics[]): VideoAnalysis['unusable'] {
  const out: VideoAnalysis['unusable'] = [];
  const dt = 1 / SAMPLE_FPS;
  let run: { start: number; reason: 'black' | 'frozen' } | null = null;
  samples.forEach((s, i) => {
    const reason = s.brightness < 14 ? 'black' : i > 0 && s.motion < 0.15 && samples[i - 1]!.motion < 0.15 ? 'frozen' : null;
    if (reason && (!run || run.reason !== reason)) {
      if (run) out.push({ start: run.start, end: s.t, reason: run.reason });
      run = { start: s.t, reason };
    } else if (!reason && run) {
      out.push({ start: run.start, end: s.t, reason: run.reason });
      run = null;
    }
  });
  if (run) out.push({ start: (run as { start: number }).start, end: samples.at(-1)!.t + dt, reason: (run as { reason: 'black' | 'frozen' }).reason });
  // Short frozen moments are normal (static product shots); only long ones are unusable.
  return out.filter((u) => u.reason === 'black' ? u.end - u.start >= 0.5 : u.end - u.start >= 3);
}

export async function analyzeVideo(file: string, durationSeconds: number, hasAudio: boolean): Promise<VideoAnalysis> {
  const r = await ffmpeg(['-i', file, '-an', '-r', String(SAMPLE_FPS), '-vf', `scale=${SAMPLE_WIDTH}:-2`, '-f', 'image2pipe', '-c:v', 'png', '-'], 600_000);
  const images = splitPngStream(r.stdout).map((b) => decodePng(b));
  const samples: FrameMetrics[] = images.map((img, i) => frameMetrics(img, i > 0 ? images[i - 1]! : null, i / SAMPLE_FPS));
  let silences: VideoAnalysis['silences'] = [];
  if (hasAudio) {
    const s = await ffmpeg(['-i', file, '-vn', '-af', 'silencedetect=n=-38dB:d=0.6', '-f', 'null', '-'], 600_000);
    silences = parseSilences(s.stderr, durationSeconds);
  }
  const silent = silences.reduce((acc, s) => acc + (s.end - s.start), 0);
  const unusable = findUnusable(samples);
  const weighted = samples.filter((s) => s.sharpness > 0);
  const total = weighted.reduce((a, s) => a + s.sharpness, 0) || 1;
  const focusX = weighted.reduce((a, s) => a + s.cx * s.sharpness, 0) / total || 0.5;
  const focusY = weighted.reduce((a, s) => a + s.cy * s.sharpness, 0) / total || 0.5;
  const best = samples.filter((s) => !unusable.some((u) => s.t >= u.start && s.t < u.end)).sort((a, b) => b.sharpness * (1 - Math.abs(b.brightness - 125) / 125) - a.sharpness * (1 - Math.abs(a.brightness - 125) / 125))[0];
  const base = { samples, silences, hasAudio, durationSeconds, unusable };
  return {
    ...base,
    soundRatio: hasAudio && durationSeconds > 0 ? Math.max(0, 1 - silent / durationSeconds) : 0,
    focusX: Math.round(Math.min(0.85, Math.max(0.15, focusX)) * 100) / 100,
    focusY: Math.round(Math.min(0.85, Math.max(0.15, focusY)) * 100) / 100,
    bestFrameTime: best?.t ?? Math.min(1, durationSeconds / 2),
    segments: pickSegments(base, Math.min(4, durationSeconds), 4, hasAudio),
  };
}
