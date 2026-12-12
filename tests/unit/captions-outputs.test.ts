import { afterEach, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { videoConfigSchema, type BrandProfile } from '../../plugins/reels/schemas/src/index.ts';
import { chunkText, cuesForLanguage, cuesFromVoiceover, parseSrt, toSrt, validateCues } from '../../plugins/reels/core/src/captions.ts';
import { normalizeHashtags, socialText, writePublishManifest } from '../../plugins/reels/core/src/outputs.ts';
import { Report } from '../../plugins/reels/core/src/report.ts';
import { cleanup, minimalProject, readJson, tempDir } from '../helpers.ts';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach(cleanup));

describe('subtitles', () => {
  it('writes and reads SRT with Unicode', () => {
    const cues = [
      { start: 0.5, end: 2.25, text: 'Zażółć gęślą jaźń' },
      { start: 2.3, end: 3661.001, text: 'Größe ändern' },
    ];
    const srt = toSrt(cues);
    expect(srt).toContain('00:00:00,500 --> 00:00:02,250');
    expect(srt).toContain('01:01:01,001');
    expect(parseSrt(srt)).toEqual(cues);
  });

  it('chunks long narration and spreads it over the segment', () => {
    expect(chunkText('a '.repeat(30).trim(), 10).every((c) => c.length <= 10)).toBe(true);
    const cues = cuesFromVoiceover([{ start: 1, text: 'This is a long sentence that will be split into readable caption chunks', duration: 4 }], 10);
    expect(cues.length).toBeGreaterThan(1);
    expect(cues[0]!.start).toBe(1);
    expect(cues.at(-1)!.end).toBeCloseTo(5, 2);
  });

  it('prefers explicit cues over voice-over', () => {
    const c = videoConfigSchema.parse(
      minimalProject({
        audio: { voiceover: { en: { segments: [{ start: 0, text: 'Narration', file: 'assets/vo.wav' }] } } },
        captions: { cues: { en: [{ start: 0, end: 1, text: 'Explicit' }] } },
      }),
    );
    expect(cuesForLanguage(c, 'en', 6)[0]!.text).toBe('Explicit');
    expect(cuesForLanguage(c, 'pl', 6)).toEqual([]);
  });

  it('validates caption timing', () => {
    const r = validateCues(
      [
        { start: 1, end: 0.5, text: 'backwards' },
        { start: 2, end: 2.3, text: 'too short' },
        { start: 3, end: 5, text: 'overlap' },
        { start: 4, end: 9, text: 'after end' },
      ],
      6,
      'en',
    );
    const codes = [...r.errors, ...r.warnings].map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['captions.timing', 'captions.short', 'captions.overlap', 'captions.after-end']));
  });
});

describe('social descriptions and publish manifest', () => {
  const brand = { hashtags: { en: ['brand', '#Demo'] } } as unknown as BrandProfile;

  it('normalizes and de-duplicates hashtags', () => {
    expect(normalizeHashtags(['demo', '#Demo', 'webgl'])).toEqual(['#demo', '#webgl']);
  });

  it('formats descriptions from project copy and brand hashtags', () => {
    const c = videoConfigSchema.parse(minimalProject({ social: { en: { instagram: { caption: 'Real demo.', hashtags: ['demo'] } } } }));
    const r = new Report();
    expect(socialText(c, brand, 'en', 'instagram', r)).toBe('Real demo.\n\n#demo #brand\n');
    expect(socialText(c, brand, 'en', 'facebook', r)).toBeNull();
    expect(r.warnings.map((w) => w.code)).toContain('social.missing');
  });

  it('enforces platform limits', () => {
    const tags = Array.from({ length: 40 }, (_, i) => `tag${i}`);
    const c = videoConfigSchema.parse(minimalProject({ social: { en: { instagram: { caption: 'x'.repeat(2300), hashtags: tags } } } }));
    const r = new Report();
    const text = socialText(c, null, 'en', 'instagram', r)!;
    expect(text.match(/#tag/g)).toHaveLength(30);
    expect(r.errors.map((e) => e.code)).toContain('social.too-long');
    expect(r.warnings.map((e) => e.code)).toContain('social.hashtags');
  });

  it('writes a manifest that always requires approval', () => {
    const dir = tempDir();
    dirs.push(dir);
    const c = videoConfigSchema.parse(minimalProject());
    const file = writePublishManifest(dir, c, [
      { language: 'en', video: 'reel.mp4', cover: 'cover.png', subtitles: null, descriptions: { instagram: 'instagram.txt' }, hashtags: [], validationStatus: 'passed', durationSeconds: 5.5 },
      { language: 'pl', video: 'reel-pl.mp4', cover: null, subtitles: null, descriptions: {}, hashtags: [], validationStatus: 'failed', durationSeconds: 5.5 },
    ]);
    const m = readJson<{ approval: { required: boolean; status: string }; variants: Array<{ readyForReview: boolean }> }>(file);
    expect(file).toBe(join(dir, 'publish-manifest.json'));
    expect(m.approval).toMatchObject({ required: true, status: 'pending' });
    expect(m.variants.map((v) => v.readyForReview)).toEqual([true, false]);
  });
});
