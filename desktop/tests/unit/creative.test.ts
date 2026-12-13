import { describe, expect, it } from 'vitest';
import { briefSchema, briefPatchSchema, type BriefInput } from '../../src/creative/brief.ts';
import { emphasisWord, planReel } from '../../src/creative/planner.ts';
import { synthesize, toWav } from '../../src/creative/music-synth.ts';
import { detectLanguage } from '../../src/i18n/detect.ts';
import { allMessages, SUPPORTED, t } from '../../src/i18n/messages.ts';
import { planTimeline } from '../../src/render/timing.ts';
import { formatDescription } from '../../src/render/reel.ts';
import { slugify } from '../../src/deps/paths.ts';
import type { Asset } from '../../src/assets/types.ts';
import { autoBrand } from '../../src/brand/store.ts';

const asset = (id: string, kind: Asset['kind'] = 'image', w = 1200, h = 1500, extra: Partial<Asset> = {}): Asset => ({
  id,
  kind,
  name: `${id}.jpg`,
  file: `/x/${id}/media.${kind === 'video' ? 'mp4' : kind === 'audio' ? 'm4a' : 'jpg'}`,
  thumb: null,
  width: w,
  height: h,
  durationSeconds: kind === 'image' ? null : 5,
  hasAlpha: false,
  palette: ['#8a5a3c', '#f2efe9'],
  source: 'user',
  origin: id,
  createdAt: '',
  ...extra,
});

const base: BriefInput = {
  instruction: 'Przygotuj rolkę promującą nasze nowe meble. Wykorzystaj załączone zdjęcia.',
  title: 'Nowe meble',
  subject: 'Szafki na wymiar',
  headline: 'Nowe szafki w czterech kolorach',
  keyPoints: ['Dąb i orzech', 'Szerokość 40–160 cm', 'Dodatkowe półki'],
  callToAction: 'Zapytaj o wycenę',
  photos: ['a1', 'a2', 'a3', 'a4'],
  facebookDescription: 'Opis FB',
  instagramDescription: 'Opis IG',
};

function plan(over: Partial<BriefInput> = {}, assets = ['a1', 'a2', 'a3', 'a4'].map((id) => asset(id))) {
  return planReel({ brief: briefSchema.parse({ ...base, ...over }), language: 'pl', assets: new Map(assets.map((a) => [a.id, a])), brand: autoBrand('Szafki', [['#8a5a3c']]), music: null, narration: null });
}

describe('language detection', () => {
  it('detects Polish, English and German instructions', () => {
    expect(detectLanguage('Przygotuj rolkę na Facebooka i Instagrama promującą nasze nowe meble. Wykorzystaj załączone zdjęcia.')).toBe('pl');
    expect(detectLanguage('Create a reel for Instagram promoting our new furniture with the attached photos')).toBe('en');
    expect(detectLanguage('Erstelle ein Video für Instagram mit unseren neuen Möbeln und den Fotos')).toBe('de');
  });
  it('falls back when unsure', () => {
    expect(detectLanguage('OK 123', 'de')).toBe('de');
  });
});

describe('user-facing messages', () => {
  it('exist in Polish, English and German and contain no technical words', () => {
    for (const lang of SUPPORTED) {
      for (const [k, v] of Object.entries(allMessages(lang))) {
        expect(v.length, `${lang}.${k}`).toBeGreaterThan(1);
        expect(v, `${lang}.${k}`).not.toMatch(/ffmpeg|remotion|json|node|npm|stack|exception|codec/i);
      }
    }
    expect(t('err_unreadable_file', 'pl', { name: 'x.heic' })).toContain('x.heic');
    expect(t('done', 'fr')).toBe(t('done', 'en'));
  });
});

describe('creative brief', () => {
  it('requires the essential texts and fills defaults', () => {
    const b = briefSchema.parse(base);
    expect(b.style).toBe('balanced');
    expect(b.music).toBe('upbeat');
    expect(b.subtitles).toBe(true);
    expect(briefSchema.safeParse({ ...base, headline: '' }).success).toBe(false);
    expect(briefSchema.safeParse({ ...base, keyPoints: ['1', '2', '3', '4', '5', '6'] }).success).toBe(false);
  });
  it('accepts partial changes for revisions', () => {
    expect(briefPatchSchema.parse({ targetSeconds: 15 })).toEqual({ targetSeconds: 15 });
    expect(briefPatchSchema.safeParse({ style: 'wild' }).success).toBe(false);
  });
});

describe('automatic planning', () => {
  it('builds a varied sequence with hook, product, gallery, features and call to action', () => {
    const p = plan();
    const types = p.config.scenes.map((s) => s.type);
    expect(types[0]).toBe('hook');
    expect(types.at(-1)).toBe('cta');
    expect(types).toEqual(expect.arrayContaining(['product-intro', 'gallery', 'features']));
    const transitions = new Set(p.config.scenes.slice(0, -1).map((s) => s.transition?.type));
    expect(transitions.size).toBeGreaterThan(1);
    expect(p.durationSeconds).toBeGreaterThanOrEqual(15);
    expect(p.durationSeconds).toBeLessThanOrEqual(30);
    expect(p.config.format).toEqual({ width: 1080, height: 1920, fps: 30 });
  });

  it('is deterministic for the same brief', () => {
    expect(JSON.stringify(plan().config)).toBe(JSON.stringify(plan().config));
  });

  it('respects a requested length ("make it shorter")', () => {
    expect(plan({ targetSeconds: 12 }).durationSeconds).toBeCloseTo(12, 1);
    expect(plan({ targetSeconds: 45 }).durationSeconds).toBeCloseTo(45, 1);
  });

  it('hits the requested length exactly even when transitions are rounded to frames', () => {
    const p = plan({ targetSeconds: 6, style: 'dynamic', keyPoints: ['Eins'], photos: ['a1', 'a2', 'a3'] });
    expect(p.durationSeconds).toBeCloseTo(6, 2);
  });

  it('changes pacing with the style', () => {
    const calm = plan({ style: 'calm' }).config.scenes[0]!.transition!.duration;
    const dynamic = plan({ style: 'dynamic' }).config.scenes[0]!.transition!.duration;
    expect(dynamic).toBeLessThan(calm);
  });

  it('includes clips, website recordings and a logo when given', () => {
    const assets = [asset('a1'), asset('v1', 'video', 1080, 1920), asset('rec', 'video', 860, 1720), asset('logo', 'image', 600, 200, { hasAlpha: true })];
    const p = plan({ photos: ['a1'], clips: ['v1'], websiteRecording: 'rec', logo: 'logo', website: 'https://example.com/' }, assets);
    const types = p.config.scenes.map((s) => s.type);
    expect(types).toEqual(expect.arrayContaining(['product-demo', 'website-demo']));
    expect(p.config.scenes.some((s) => s.overlays.some((o) => o.type === 'image'))).toBe(true);
    const cta = p.config.scenes.at(-1)!;
    expect(cta.props).toMatchObject({ url: 'example.com', showLogo: true });
  });

  it('recovers from missing assets and works without any media (text-only design)', () => {
    const p = plan({ photos: ['gone'] }, []);
    expect(p.notes).toEqual(expect.arrayContaining(['missing-asset:gone', 'no-media']));
    expect(p.config.scenes[0]!.type).toBe('hook');
    expect(p.config.scenes.at(-1)!.props).toMatchObject({ showLogo: false });
  });

  it('never cuts narration: the video is at least as long as the voice', () => {
    const p = planReel({ brief: briefSchema.parse({ ...base, targetSeconds: 10, narration: 'x' }), language: 'pl', assets: new Map(), brand: null, music: null, narration: { file: '/n.wav', durationSeconds: 14 } });
    expect(planTimeline(p.config).durationSeconds).toBeGreaterThanOrEqual(15);
    expect(p.config.captions.burnIn).toBe(true);
  });

  it('adds music with its licence note', () => {
    const p = planReel({ brief: briefSchema.parse(base), language: 'pl', assets: new Map(), brand: null, music: { file: '/m/upbeat.m4a', license: 'Generated' }, narration: null });
    expect(p.config.audio.music).toMatchObject({ source: 'assets/music.m4a', license: 'Generated' });
  });

  it('picks a word to emphasise', () => {
    expect(emphasisWord('Nowe szafki w czterech kolorach')).toEqual(['czterech']);
    expect(emphasisWord('Ja')).toEqual([]);
  });
});

describe('outputs and helpers', () => {
  it('formats descriptions with de-duplicated hashtags', () => {
    expect(formatDescription('Nowość!', ['meble', '#Meble', 'szafki'])).toBe('Nowość!\n\n#meble #Meble #szafki\n');
    expect(formatDescription('Tekst', [])).toBe('Tekst\n');
    expect(formatDescription('T', ['a', 'b', 'c'], 2)).toBe('T\n\n#a #b\n');
  });
  it('creates readable folder names', () => {
    expect(slugify('Nowe meble – wiosna 2026!')).toBe('nowe-meble-wiosna-2026');
    expect(slugify('Łóżka & Größe')).toBe('lozka-grosse');
    expect(slugify('???')).toBe('rolka');
  });
  it('builds automatic palettes from photos', () => {
    const b = autoBrand('X', [['#f2efe9', '#8a3c1c'], ['#202020']]);
    expect(b.colors.primary).toBe('#8A3C1C');
    expect(b.backgrounds.length).toBeGreaterThan(0);
  });
  it('synthesizes deterministic, non-clipping music loops', () => {
    const a = synthesize('upbeat', 8000);
    const b = synthesize('upbeat', 8000);
    expect(a.length).toBe(b.length);
    expect(a[12345]).toBe(b[12345]);
    let peak = 0;
    for (const v of a) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeLessThanOrEqual(0.86);
    expect(peak).toBeGreaterThan(0.1);
    expect(toWav(a, 8000).subarray(0, 4).toString()).toBe('RIFF');
  });
});
