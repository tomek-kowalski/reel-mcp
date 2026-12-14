// Final verification of a finished reel: success is reported for the verified file only, never
// merely because the renderer exited without an error.
import { existsSync, statSync } from 'node:fs';
import { ffprobe } from '../validation/ffmpeg.ts';

export interface ExpectedVideo {
  width: number;
  height: number;
  fps: number;
  /** Planned duration from the timeline (not measured from the file). */
  durationSeconds: number;
}

export interface QualitySummary {
  status: 'passed' | 'failed' | 'incomplete';
  checksPassed: number;
  checksFailed: number;
  checksSkipped: number;
  failed: string[];
}

export interface VerificationProblem {
  /** fail_output (file missing, empty, unreadable or wrong) or fail_quality (a required check failed). */
  kind: 'output' | 'quality';
  code: string;
  detail: string;
}

export interface Verification {
  ok: boolean;
  problems: VerificationProblem[];
  measured: { bytes: number; width: number | null; height: number | null; durationSeconds: number | null; codec: string | null } | null;
}

/** Duration tolerance: two frames plus AAC padding at the end of the audio track. */
export function durationTolerance(fps: number): number {
  return 2 / fps + 0.1;
}

export async function verifyFinalOutput(file: string, expected: ExpectedVideo, quality: QualitySummary | null): Promise<Verification> {
  const problems: VerificationProblem[] = [];
  const fail = (kind: VerificationProblem['kind'], code: string, detail: string): Verification => {
    problems.push({ kind, code, detail });
    return { ok: false, problems, measured: null };
  };
  if (!file || !existsSync(file)) return fail('output', 'output.missing', `file not found: ${file}`);
  const bytes = statSync(file).size;
  if (bytes === 0) return fail('output', 'output.empty', 'file is empty');
  let probe: Awaited<ReturnType<typeof ffprobe>>;
  try {
    probe = await ffprobe(file);
  } catch (e) {
    return fail('output', 'output.unreadable', (e as Error).message.slice(0, 300));
  }
  const v = probe.streams.find((s) => s.codec_type === 'video');
  const duration = Number(probe.format.duration ?? v?.duration ?? NaN);
  const measured = { bytes, width: v?.width ?? null, height: v?.height ?? null, durationSeconds: Number.isFinite(duration) ? duration : null, codec: v?.codec_name ?? null };
  if (!v) problems.push({ kind: 'output', code: 'output.no-video', detail: 'no video stream' });
  else {
    if (v.codec_name !== 'h264') problems.push({ kind: 'output', code: 'output.codec', detail: `codec ${v.codec_name}` });
    if (v.width !== expected.width || v.height !== expected.height) problems.push({ kind: 'output', code: 'output.resolution', detail: `${v.width}x${v.height}, expected ${expected.width}x${expected.height}` });
  }
  if (!Number.isFinite(duration) || duration <= 0) problems.push({ kind: 'output', code: 'output.duration', detail: 'no duration' });
  else if (Math.abs(duration - expected.durationSeconds) > durationTolerance(expected.fps)) {
    problems.push({ kind: 'output', code: 'output.duration', detail: `${duration.toFixed(3)} s, expected ${expected.durationSeconds.toFixed(3)} s` });
  }
  if (!quality) problems.push({ kind: 'quality', code: 'quality.missing', detail: 'quality checks did not run' });
  else if (quality.status !== 'passed') problems.push({ kind: 'quality', code: `quality.${quality.status}`, detail: quality.failed.join(', ') || `${quality.checksSkipped} required check(s) skipped` });
  return { ok: problems.length === 0, problems, measured };
}
