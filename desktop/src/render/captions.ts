import type { CaptionCue, VideoConfig } from '../schemas/index.ts';
import { Report } from '../validation/report.ts';

function srtTime(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const r = ms % 1000;
  const p = (n: number, l = 2) => String(n).padStart(l, '0');
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
}

export function toSrt(cues: CaptionCue[]): string {
  return (
    [...cues]
      .sort((a, b) => a.start - b.start)
      .map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text.trim()}\n`)
      .join('\n')
  );
}

export function parseSrt(text: string): CaptionCue[] {
  const toSec = (t: string) => {
    const m = /(\d+):(\d+):(\d+)[,.](\d+)/.exec(t);
    if (!m) throw new Error(`Bad SRT time "${t}"`);
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
  };
  return text
    .replace(/\r/g, '')
    .split(/\n\n+/)
    .map((block) => block.trim().split('\n'))
    .filter((lines) => lines.length >= 3)
    .map((lines) => {
      const [a, b] = lines[1]!.split('-->');
      return { start: toSec(a!.trim()), end: toSec(b!.trim()), text: lines.slice(2).join('\n') };
    });
}

/** Splits text into caption chunks of at most `maxChars` characters, at word boundaries. */
export function chunkText(text: string, maxChars = 42): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > maxChars) {
      chunks.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) chunks.push(cur);
  return chunks;
}

/**
 * Builds cues from voice-over segments. Each segment's time span (measured audio duration, or
 * the time until the next segment) is divided between its chunks by character count.
 */
export function cuesFromVoiceover(segments: Array<{ start: number; text: string; duration?: number }>, totalSeconds: number, maxChars = 42): CaptionCue[] {
  const sorted = [...segments].sort((a, b) => a.start - b.start);
  const cues: CaptionCue[] = [];
  sorted.forEach((seg, i) => {
    const next = sorted[i + 1]?.start ?? totalSeconds;
    const end = Math.min(next, seg.duration !== undefined ? seg.start + seg.duration : next, totalSeconds);
    const chunks = chunkText(seg.text, maxChars);
    const totalChars = chunks.reduce((s, c) => s + c.length, 0);
    let t = seg.start;
    for (const c of chunks) {
      const d = ((end - seg.start) * c.length) / totalChars;
      cues.push({ start: round(t), end: round(t + d), text: c });
      t += d;
    }
  });
  return cues;
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function cuesForLanguage(config: VideoConfig, language: string, totalSeconds: number): CaptionCue[] {
  const explicit = config.captions.cues[language];
  if (explicit && explicit.length > 0) return explicit;
  const vo = config.audio.voiceover[language];
  if (config.captions.fromVoiceover && vo && vo.segments.length > 0) return cuesFromVoiceover(vo.segments, totalSeconds);
  return [];
}

export function validateCues(cues: CaptionCue[], totalSeconds: number, language: string, report: Report = new Report()): Report {
  const sorted = [...cues].sort((a, b) => a.start - b.start);
  sorted.forEach((c, i) => {
    const path = `captions.cues.${language}[${i}]`;
    if (c.end <= c.start) report.error('captions.timing', `Caption "${c.text}" ends before it starts`, path);
    if (c.end > totalSeconds + 0.05) report.error('captions.after-end', `Caption "${c.text}" ends at ${c.end}s, after the video (${totalSeconds.toFixed(2)}s)`, path);
    if (c.end - c.start < 0.7) report.warn('captions.short', `Caption "${c.text}" is shown for less than 0.7 s`, path);
    const cps = c.text.length / Math.max(0.01, c.end - c.start);
    if (cps > 20) report.warn('captions.fast', `Caption "${c.text}" needs ${cps.toFixed(0)} characters/s; over 20 is hard to read`, path);
    if (c.text.split('\n').some((l) => l.length > 42)) report.recommend('captions.long-line', `Caption line over 42 characters: "${c.text}"`, path);
    const next = sorted[i + 1];
    if (next && next.start < c.end - 0.001) report.warn('captions.overlap', `Captions "${c.text}" and "${next.text}" overlap`, path);
  });
  return report;
}
