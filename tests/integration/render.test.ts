import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderProject } from '../../plugins/reels/core/src/render.ts';
import { ffprobe } from '../../plugins/reels/core/src/ffmpeg.ts';
import { analyzeAudio } from '../../plugins/reels/core/src/media-analysis.ts';
import { encodePng } from '../../plugins/reels/core/src/png.ts';
import { validateOutput } from '../../plugins/reels/core/src/validate-output.ts';
import { getPlatform } from '../../plugins/reels/core/src/platforms.ts';
import { parseSrt } from '../../plugins/reels/core/src/captions.ts';
import { cleanup, readJson, tempDir, writeJson, writeSineWav } from '../helpers.ts';

/** Gradient PNG generated in JS (no external assets). */
function gradientPng(file: string, w: number, h: number, a: [number, number, number], b: [number, number, number]): void {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = (x / w + y / h) / 2;
      data.set([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 255].map(Math.round), (y * w + x) * 4);
    }
  }
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, encodePng({ width: w, height: h, data }));
}

let dir: string;
let result: Awaited<ReturnType<typeof renderProject>>;

beforeAll(async () => {
  dir = tempDir('reels-int-');
  gradientPng(join(dir, 'assets', 'shot-1.png'), 540, 960, [30, 60, 160], [240, 120, 40]);
  gradientPng(join(dir, 'assets', 'shot-2.png'), 540, 960, [20, 140, 90], [250, 230, 120]);
  writeSineWav(join(dir, 'assets', 'music.wav'), 12, 220, 0.25);
  writeSineWav(join(dir, 'assets', 'vo-en.wav'), 2, 660, 0.3);
  writeSineWav(join(dir, 'assets', 'vo-de.wav'), 2, 550, 0.3);
  mkdirSync(join(dir, 'compositions'), { recursive: true });
  writeFileSync(
    join(dir, 'compositions', 'index.tsx'),
    `import React from 'react';
import { useCurrentFrame } from 'remotion';
import { SafeBox, AutoFitText, type CustomSceneProps } from '@reels/renderer';

const Countdown: React.FC<CustomSceneProps> = ({ sceneId, props }) => {
  const frame = useCurrentFrame();
  const n = Math.max(1, Number(props.from) - Math.floor(frame / 30));
  return (
    <SafeBox>
      <AutoFitText probeKey={sceneId + ':n'} text={String(n)} width={600} height={400} max={300} />
    </SafeBox>
  );
};

export const components = { Countdown };
`,
  );
  writeJson(join(dir, 'project.json'), {
    schemaVersion: 1,
    id: 'integration',
    language: 'en',
    languages: ['en', 'de'],
    brandProfile: 'demo-studio',
    scenes: [
      { id: 'hook', type: 'hook', duration: 2.5, props: { text: { en: 'Real render test', de: 'Echter Rendertest' }, emphasis: ['render'] } },
      { id: 'gallery', type: 'gallery', duration: 3, props: { images: [{ source: 'assets/shot-1.png' }, { source: 'assets/shot-2.png' }], layout: 'carousel' } },
      { id: 'count', type: 'custom', duration: 2, props: { component: 'Countdown', props: { from: 3 } } },
      { id: 'stats', type: 'statistics', duration: 2.5, props: { items: [{ value: 2, label: { en: 'Generated images', de: 'Erzeugte Bilder' } }], provenance: 'Counted in this test fixture' } },
      { id: 'cta', type: 'cta', duration: 2.5, props: { text: { en: 'Done', de: 'Fertig' } } },
    ],
    audio: {
      music: { source: 'assets/music.wav', license: 'Generated sine tone (test fixture)', volume: 0.6 },
      voiceover: { en: { file: 'assets/vo-en.wav' }, de: { file: 'assets/vo-de.wav' } },
    },
    captions: { cues: { en: [{ start: 0.5, end: 2, text: 'Hello' }], de: [{ start: 0.5, end: 2, text: 'Hallo' }] } },
    social: { en: { instagram: { caption: 'Test', hashtags: ['test'] } }, de: { instagram: { caption: 'Test DE' } } },
    platforms: ['instagram'],
    output: { quality: 'draft' },
  });
  result = await renderProject({ projectDir: dir, languages: ['all'], log: () => {} });
}, 900_000);

afterAll(() => cleanup(dir));

describe('rendering (real Remotion render, no mocks)', () => {
  it('renders one MP4 per language with cover, subtitles, descriptions and reports', () => {
    expect(result.variants.map((v) => v.video)).toEqual(['reel-en.mp4', 'reel-de.mp4']);
    for (const f of ['reel-en.mp4', 'reel-de.mp4', 'cover-en.png', 'cover-de.png', 'subtitles-en.srt', 'subtitles-de.srt', 'instagram-en.txt', 'instagram-de.txt', 'metadata.json', 'validation.json', 'publish-manifest.json']) {
      expect(existsSync(join(dir, 'output', f)), f).toBe(true);
    }
    expect(parseSrt(readFileSync(join(dir, 'output', 'subtitles-de.srt'), 'utf8'))[0]!.text).toBe('Hallo');
    expect(readFileSync(join(dir, 'output', 'instagram-en.txt'), 'utf8')).toContain('#test');
  });

  it('passes technical validation including browser layout checks', () => {
    for (const v of result.variants) {
      const failed = v.report.checks.filter((c) => c.status === 'failed' || c.status === 'skipped');
      expect(failed, JSON.stringify(failed)).toEqual([]);
      expect(v.report.errors, JSON.stringify(v.report.errors)).toEqual([]);
      expect(v.layoutSamples).toBeGreaterThanOrEqual(5);
    }
    const report = readJson<{ status: string }>(join(dir, 'output', 'validation.json'));
    expect(report.status).toBe('passed');
  });

  it('encodes H.264 yuv420p video with AAC audio at the expected size and length', async () => {
    const p = await ffprobe(join(dir, 'output', 'reel-en.mp4'));
    const v = p.streams.find((s) => s.codec_type === 'video')!;
    const a = p.streams.find((s) => s.codec_type === 'audio')!;
    expect([v.codec_name, v.pix_fmt, v.width, v.height]).toEqual(['h264', 'yuv420p', 540, 960]);
    expect(a.codec_name).toBe('aac');
    // 12.5 s of scenes minus four default transitions of 0.4 s (demo-studio is "dynamic").
    expect(Number(p.format.duration)).toBeCloseTo(12.5 - 4 * 0.4, 1);
  });

  it('mixes audio without clipping', async () => {
    const st = await analyzeAudio(join(dir, 'output', 'reel-en.mp4'));
    expect(st.clippedSamples).toBe(0);
    expect(st.peakDb).toBeLessThan(0);
    expect(st.peakDb).toBeGreaterThan(-30);
  });

  it('extracts representative frames and a contact sheet', () => {
    const frames = join(dir, 'previews', 'frames', 'en');
    expect(existsSync(join(frames, 'contact-sheet.png'))).toBe(true);
    const report = readJson<{ variants: { en: { frames: string[] } } }>(join(dir, 'output', 'validation.json'));
    expect(report.variants.en.frames).toHaveLength(8);
  });

  it('fails validation for a file that does not match the expected format', async () => {
    const r = await validateOutput(join(dir, 'output', 'reel-en.mp4'), { width: 1080, height: 1920, fps: 25, durationSeconds: 30, expectAudio: true, platforms: [getPlatform('instagram')] }, join(dir, 'previews', 'neg'));
    const failed = r.report.checks.filter((c) => c.status === 'failed').map((c) => c.id);
    expect(failed).toEqual(expect.arrayContaining(['video.resolution', 'video.fps', 'video.duration']));
    expect(r.report.status()).toBe('failed');
  });

  it('reports a missing file as failed, not passed', async () => {
    const r = await validateOutput(join(dir, 'output', 'nope.mp4'), { width: 1080, height: 1920, fps: 30, durationSeconds: 5, expectAudio: false, platforms: [] }, join(dir, 'previews', 'neg2'));
    expect(r.report.status()).toBe('failed');
  });

  it('refuses to render a project with missing assets', async () => {
    const bad = tempDir('reels-int-bad-');
    writeJson(join(bad, 'project.json'), { schemaVersion: 1, id: 'bad', language: 'en', scenes: [{ id: 'd', type: 'product-demo', duration: 5, props: { source: 'recordings/none.mp4' } }] });
    await expect(renderProject({ projectDir: bad, log: () => {} })).rejects.toThrow(/Asset not found/);
    cleanup(bad);
  });
});
