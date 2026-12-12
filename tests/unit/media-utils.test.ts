import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { composeGrid, decodePng, encodePng, imageStats } from '../../plugins/reels/core/src/png.ts';
import { findBlackSegments, normalizationGainDb, parseWav, pcmStats, splitPngStream, toDb } from '../../plugins/reels/core/src/media-analysis.ts';
import { isFastStart, topLevelBoxes } from '../../plugins/reels/core/src/mp4.ts';
import { checkLayout, parseLayoutLogs } from '../../plugins/reels/core/src/layout-check.ts';
import { Report } from '../../plugins/reels/core/src/report.ts';
import { cleanup, tempDir, writeSineWav } from '../helpers.ts';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach(cleanup));

function solid(w: number, h: number, rgb: [number, number, number]) {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...rgb, 255], i * 4);
  return { width: w, height: h, data };
}

describe('PNG codec and frame statistics', () => {
  it('round-trips RGBA images', () => {
    const img = solid(7, 5, [10, 200, 30]);
    img.data.set([255, 0, 0, 128], 4 * 3);
    const back = decodePng(encodePng(img));
    expect(back.width).toBe(7);
    expect(Array.from(back.data)).toEqual(Array.from(img.data));
  });

  it('computes luminance statistics and detects black frames', () => {
    expect(imageStats(solid(4, 4, [0, 0, 0])).meanLuma).toBe(0);
    expect(imageStats(solid(4, 4, [255, 255, 255])).meanLuma).toBeCloseTo(255, 0);
    const samples = [0, 0.5, 1, 1.5, 2].map((t, i) => ({ time: t, ...imageStats(solid(2, 2, i === 1 || i === 2 ? [0, 0, 0] : [200, 200, 200])) }));
    expect(findBlackSegments(samples, 2, 0.5)).toEqual([{ start: 0.5, end: 1.5 }]);
    expect(findBlackSegments(samples, 2, 2)).toEqual([]);
  });

  it('composes contact sheets and splits PNG streams', () => {
    const a = encodePng(solid(3, 2, [1, 2, 3]));
    const b = encodePng(solid(3, 2, [4, 5, 6]));
    expect(splitPngStream(Buffer.concat([a, b]))).toHaveLength(2);
    const grid = composeGrid([decodePng(a), decodePng(b), decodePng(a)], 2, 1);
    expect(grid.width).toBe(2 * 3 + 3);
    expect(grid.height).toBe(2 * 2 + 3);
  });
});

describe('audio analysis helpers', () => {
  it('parses WAV and measures peak, RMS and clipping', () => {
    const dir = tempDir();
    dirs.push(dir);
    const file = join(dir, 'tone.wav');
    writeSineWav(file, 0.5, 440, 0.5);
    const wav = parseWav(readFileSync(file));
    expect(wav.sampleRate).toBe(48_000);
    expect(wav.channels).toBe(2);
    const s = pcmStats(wav.samples);
    expect(s.peak).toBeCloseTo(0.5, 2);
    expect(toDb(s.rms)).toBeCloseTo(toDb(0.5 / Math.SQRT2), 1);
    expect(s.clipped).toBe(0);
    writeSineWav(file, 0.1, 440, 1.2);
    expect(pcmStats(parseWav(readFileSync(file)).samples).clipped).toBeGreaterThan(0);
  });

  it('computes normalization gain limited by peaks', () => {
    expect(normalizationGainDb({ integratedLufs: -20, rmsDb: -20, peakDb: -10, truePeakDb: -10 }, -14)).toBe(6);
    expect(normalizationGainDb({ integratedLufs: -20, rmsDb: -20, peakDb: -3, truePeakDb: -3 }, -14)).toBe(2);
    expect(normalizationGainDb({ integratedLufs: null, rmsDb: -18, peakDb: -6, truePeakDb: null }, -14)).toBe(4);
  });
});

describe('MP4 structure', () => {
  it('detects fast-start files and truncated files', () => {
    const dir = tempDir();
    dirs.push(dir);
    const box = (type: string, size: number) => {
      const b = Buffer.alloc(size);
      b.writeUInt32BE(size, 0);
      b.write(type, 4, 'latin1');
      return b;
    };
    const fast = join(dir, 'fast.mp4');
    writeFileSync(fast, Buffer.concat([box('ftyp', 16), box('moov', 32), box('mdat', 64)]));
    expect(isFastStart(fast)).toBe(true);
    const slow = join(dir, 'slow.mp4');
    writeFileSync(slow, Buffer.concat([box('ftyp', 16), box('mdat', 64), box('moov', 32)]));
    expect(isFastStart(slow)).toBe(false);
    const broken = join(dir, 'broken.mp4');
    writeFileSync(broken, Buffer.concat([box('ftyp', 16), box('mdat', 64)]).subarray(0, 50));
    expect(() => topLevelBoxes(broken)).toThrow(/truncated/);
  });
});

describe('browser layout checks', () => {
  const sample = (items: Array<Partial<{ key: string; x: number; y: number; w: number; h: number; fontSize: number; overflow: boolean }>>, scene = 'hook') =>
    `[reels:layout]${JSON.stringify({ scene, frame: 10, language: 'de', width: 1080, height: 1920, items: items.map((i) => ({ key: 'k', text: 'Text', x: 100, y: 400, w: 800, h: 200, fontSize: 80, overflow: false, visible: true, ...i })) })}`;
  const safe = { top: 0.14, bottom: 0.35, left: 0.06, right: 0.06 };

  it('parses and de-duplicates probe logs', () => {
    const logs = [sample([{}]), sample([{}]), 'unrelated', '[reels:layout]{broken'];
    expect(parseLayoutLogs(logs)).toHaveLength(1);
  });

  it('reports overflow, safe-zone violations, low captions and small text', () => {
    const logs = [
      sample([{ overflow: true }]),
      sample([{ key: 'cta:text', y: 100 }], 'cta'),
      sample([{ key: 'captions', y: 1200, h: 120 }], 'captions-0'),
      sample([{ key: 'features:item', fontSize: 20 }], 'features'),
    ];
    const r = checkLayout(parseLayoutLogs(logs), safe, { minFontSizePx: 36, captionsMaxBottom: 0.65 }, new Report());
    const codes = [...r.errors, ...r.warnings].map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['layout.overflow', 'layout.safe-zone', 'captions.position', 'layout.small-text']));
  });

  it('passes text inside the safe zone', () => {
    const r = checkLayout(parseLayoutLogs([sample([{}])]), safe, { minFontSizePx: 36, captionsMaxBottom: 0.65 });
    expect(r.issues).toHaveLength(0);
  });
});
