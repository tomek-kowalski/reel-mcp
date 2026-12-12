import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlatformProfile } from '../../schemas/src/index.ts';
import { ffprobe, parseRate, type ProbeResult } from './ffmpeg.ts';
import { analyzeAudio, extractFrameFile, findBlackSegments, frameAt, scanFrames } from './media-analysis.ts';
import { isFastStart, topLevelBoxes } from './mp4.ts';
import { composeGrid, encodePng } from './png.ts';
import { Report } from './report.ts';

export const REQUIRED_OUTPUT_CHECKS = [
  'file.exists',
  'file.integrity',
  'video.resolution',
  'video.aspect',
  'video.duration',
  'video.fps',
  'video.codec',
  'video.pixel-format',
  'audio.codec',
  'audio.clipping',
  'mp4.faststart',
  'frames.black',
  'frames.extracted',
];

export interface ExpectedOutput {
  width: number;
  height: number;
  fps: number;
  durationSeconds: number;
  /** Whether the project has any audio (music or narration). */
  expectAudio: boolean;
  platforms: PlatformProfile[];
}

export interface OutputValidation {
  report: Report;
  probe: ProbeResult | null;
  frames: string[];
  contactSheet: string | null;
}

/**
 * Validates a rendered MP4 with FFprobe, FFmpeg decoding and frame statistics. Checks that
 * cannot run are reported as "skipped", which keeps the overall status "incomplete".
 */
export async function validateOutput(file: string, expected: ExpectedOutput, framesDir: string): Promise<OutputValidation> {
  const report = new Report();
  const frames: string[] = [];
  if (!existsSync(file) || statSync(file).size === 0) {
    report.check({ id: 'file.exists', label: 'Output file exists', status: 'failed', detail: file });
    report.error('file.missing', `Rendered file not found or empty: ${file}`);
    return { report, probe: null, frames, contactSheet: null };
  }
  const size = statSync(file).size;
  report.check({ id: 'file.exists', label: 'Output file exists', status: 'passed', measured: { bytes: size } });

  // Container integrity: MP4 box structure, then a full decode pass.
  try {
    const boxes = topLevelBoxes(file);
    const fast = isFastStart(file);
    report.check({ id: 'mp4.faststart', label: 'Fast start (moov before mdat)', status: fast ? 'passed' : 'failed', measured: boxes.map((b) => b.type) });
    if (!fast) report.error('mp4.not-faststart', 'The moov atom is after mdat; the file is not web-optimized');
  } catch (e) {
    report.check({ id: 'mp4.faststart', label: 'Fast start (moov before mdat)', status: 'failed', detail: (e as Error).message });
    report.error('file.corrupt', `MP4 structure is broken: ${(e as Error).message}`);
  }

  let probe: ProbeResult;
  try {
    probe = await ffprobe(file);
  } catch (e) {
    report.check({ id: 'file.integrity', label: 'File integrity', status: 'failed', detail: (e as Error).message });
    report.error('file.unreadable', (e as Error).message);
    return { report, probe: null, frames, contactSheet: null };
  }
  const v = probe.streams.find((s) => s.codec_type === 'video');
  const a = probe.streams.find((s) => s.codec_type === 'audio');
  if (!v) {
    report.check({ id: 'file.integrity', label: 'File integrity', status: 'failed', detail: 'no video stream' });
    report.error('video.missing', 'The file has no video stream');
    return { report, probe, frames, contactSheet: null };
  }

  // Resolution and aspect
  const resOk = v.width === expected.width && v.height === expected.height;
  report.check({ id: 'video.resolution', label: 'Resolution', status: resOk ? 'passed' : 'failed', measured: `${v.width}x${v.height}`, expected: `${expected.width}x${expected.height}` });
  if (!resOk) report.error('video.resolution', `Resolution ${v.width}×${v.height}, expected ${expected.width}×${expected.height}`);
  const sar = v.sample_aspect_ratio && v.sample_aspect_ratio !== '0:1' ? v.sample_aspect_ratio : '1:1';
  const ratio = (v.width ?? 0) / (v.height ?? 1);
  const aspectOk = Math.abs(ratio - 9 / 16) < 0.005 && sar === '1:1';
  report.check({ id: 'video.aspect', label: 'Aspect ratio 9:16, square pixels', status: aspectOk ? 'passed' : expected.width / expected.height === ratio && sar === '1:1' ? 'warning' : 'failed', measured: { ratio: Number(ratio.toFixed(4)), sar } });
  if (!aspectOk) report.warn('video.aspect', `Aspect ratio ${ratio.toFixed(4)} (SAR ${sar}); Reels expect 9:16 with square pixels`);

  // Duration
  const duration = Number(probe.format.duration ?? v.duration);
  const durOk = Math.abs(duration - expected.durationSeconds) <= 1.5 / expected.fps + 0.05;
  report.check({ id: 'video.duration', label: 'Duration', status: durOk ? 'passed' : 'failed', measured: duration, expected: expected.durationSeconds });
  if (!durOk) report.error('video.duration', `Duration ${duration.toFixed(3)}s, expected ${expected.durationSeconds.toFixed(3)}s`);
  for (const p of expected.platforms) {
    if (duration < p.durationSeconds.min) report.error('platform.duration', `${p.label}: shorter than ${p.durationSeconds.min}s`);
    if (p.durationSeconds.max !== null && duration > p.durationSeconds.max) report.error('platform.duration', `${p.label}: longer than ${p.durationSeconds.max}s`);
    if (duration > p.durationSeconds.recommendedMax) report.warn('platform.duration', `${p.label}: longer than the recommended ${p.durationSeconds.recommendedMax}s`);
    if (size > p.encoding.maxFileSizeBytes) report.error('platform.size', `${p.label}: file is larger than ${p.encoding.maxFileSizeBytes} bytes`);
    const kbps = (size * 8) / 1000 / duration;
    if (kbps > p.encoding.recommendedMaxBitrateKbps) report.recommend('platform.bitrate', `${p.label}: ${kbps.toFixed(0)} kbps is above the recommended ${p.encoding.recommendedMaxBitrateKbps} kbps`);
  }

  // Frame rate
  const fps = parseRate(v.avg_frame_rate) ?? parseRate(v.r_frame_rate);
  const fpsOk = fps !== null && Math.abs(fps - expected.fps) < 0.01;
  report.check({ id: 'video.fps', label: 'Frame rate', status: fpsOk ? 'passed' : 'failed', measured: fps, expected: expected.fps });
  if (!fpsOk) report.error('video.fps', `Frame rate ${fps}, expected ${expected.fps}`);

  // Codecs and pixel format
  const codecOk = v.codec_name === 'h264';
  report.check({ id: 'video.codec', label: 'Video codec H.264', status: codecOk ? 'passed' : 'failed', measured: `${v.codec_name} ${v.profile ?? ''}`.trim() });
  if (!codecOk) report.error('video.codec', `Video codec ${v.codec_name}, expected h264`);
  const pixOk = v.pix_fmt === 'yuv420p';
  report.check({ id: 'video.pixel-format', label: 'Pixel format yuv420p', status: pixOk ? 'passed' : 'failed', measured: v.pix_fmt });
  if (!pixOk) report.error('video.pixel-format', `Pixel format ${v.pix_fmt}, expected yuv420p`);

  if (a) {
    const aOk = a.codec_name === 'aac';
    report.check({ id: 'audio.codec', label: 'Audio codec AAC', status: aOk ? 'passed' : 'failed', measured: { codec: a.codec_name, sampleRate: a.sample_rate, channels: a.channels } });
    if (!aOk) report.error('audio.codec', `Audio codec ${a.codec_name}, expected aac`);
  } else if (expected.expectAudio) {
    report.check({ id: 'audio.codec', label: 'Audio codec AAC', status: 'failed', detail: 'audio expected but missing' });
    report.error('audio.missing', 'The project has audio but the video has no audio stream');
  } else {
    report.check({ id: 'audio.codec', label: 'Audio codec AAC', status: 'passed', detail: 'no audio in project; no audio stream (expected)' });
  }

  // Full decode (integrity) + black frames via sampled frames
  try {
    const sps = 4;
    const samples = await scanFrames(file, sps);
    const expectedSamples = Math.floor(duration * sps);
    const intact = samples.length >= expectedSamples - 2;
    report.check({ id: 'file.integrity', label: 'File decodes completely', status: intact ? 'passed' : 'failed', measured: { decodedSamples: samples.length, expectedSamples } });
    if (!intact) report.error('file.truncated', `Only ${samples.length} of ~${expectedSamples} sample frames decoded`);
    const black = findBlackSegments(samples, sps, 0.5);
    report.check({ id: 'frames.black', label: 'No unexpected black frames', status: black.length === 0 ? 'passed' : 'failed', measured: black });
    for (const b of black) report.error('frames.black', `Black frames from ${b.start.toFixed(2)}s to ${b.end.toFixed(2)}s`);
    const flat = samples.filter((s) => s.stdLuma < 3 && s.meanLuma >= 12);
    if (flat.length > samples.length * 0.3) report.warn('frames.flat', `${flat.length} of ${samples.length} sampled frames are a single flat colour`);
  } catch (e) {
    report.check({ id: 'file.integrity', label: 'File decodes completely', status: 'failed', detail: (e as Error).message });
    report.check({ id: 'frames.black', label: 'No unexpected black frames', status: 'skipped', detail: (e as Error).message });
    report.error('file.decode', `Decoding failed: ${(e as Error).message}`);
  }

  // Audio levels
  if (a) {
    try {
      const st = await analyzeAudio(file);
      const clipped = st.clippedRatio > 0.0001 || (st.truePeakDb !== null && st.truePeakDb > 0);
      report.check({ id: 'audio.clipping', label: 'No audio clipping', status: clipped ? 'failed' : 'passed', measured: { peakDb: round(st.peakDb), truePeakDb: st.truePeakDb, clippedSamples: st.clippedSamples, integratedLufs: st.integratedLufs } });
      if (clipped) report.error('audio.clipping', `Audio clips (${st.clippedSamples} samples at full scale, true peak ${st.truePeakDb ?? 'n/a'} dBTP)`);
      if (st.integratedLufs !== null && (st.integratedLufs < -20 || st.integratedLufs > -9)) report.warn('audio.loudness', `Integrated loudness ${st.integratedLufs} LUFS; around -14 LUFS is typical for social video`);
      if (Number.isFinite(st.peakDb) && st.peakDb < -40) report.warn('audio.silent', 'The audio track is nearly silent');
    } catch (e) {
      report.check({ id: 'audio.clipping', label: 'No audio clipping', status: 'skipped', detail: (e as Error).message });
    }
  } else {
    report.check({ id: 'audio.clipping', label: 'No audio clipping', status: 'passed', detail: 'no audio stream' });
  }

  // Representative frames + contact sheet for visual inspection
  let contactSheet: string | null = null;
  try {
    rmSync(framesDir, { recursive: true, force: true });
    mkdirSync(framesDir, { recursive: true });
    const count = 8;
    const times = Array.from({ length: count }, (_, i) => Math.min(duration - 0.05, ((i + 0.5) / count) * duration));
    for (const [i, t] of times.entries()) {
      const out = join(framesDir, `frame-${String(i + 1).padStart(2, '0')}-${t.toFixed(2)}s.png`);
      await extractFrameFile(file, t, out);
      frames.push(out);
    }
    const thumbs = [];
    for (const t of times) thumbs.push(await frameAt(file, t, 270));
    contactSheet = join(framesDir, 'contact-sheet.png');
    writeFileSync(contactSheet, encodePng(composeGrid(thumbs, 4)));
    report.check({ id: 'frames.extracted', label: 'Representative frames extracted', status: 'passed', measured: { frames: frames.length } });
  } catch (e) {
    report.check({ id: 'frames.extracted', label: 'Representative frames extracted', status: 'failed', detail: (e as Error).message });
  }
  return { report, probe, frames, contactSheet };
}

function round(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : n;
}
