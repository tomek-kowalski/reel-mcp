import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { brandProfileSchema, recordingSchema, storyboardSchema, videoConfigSchema } from '../../plugins/reels/schemas/src/index.ts';
import { minimalProject, readJson, REPO } from '../helpers.ts';

describe('video configuration schema', () => {
  it('accepts the example from the specification', () => {
    const spec = {
      schemaVersion: 1,
      id: 'furniture-configurator-demo',
      language: 'pl',
      platforms: ['instagram', 'facebook'],
      format: { width: 1080, height: 1920, fps: 30 },
      brandProfile: 'foreachurl',
      scenes: [
        { id: 'intro', type: 'hook', duration: 3, props: { text: 'Zaprojektuj swoje meble w 3D', animation: 'slide-up' } },
        { id: 'demonstration', type: 'product-demo', duration: 12, props: { source: 'assets/configurator.mp4' } },
        { id: 'features', type: 'features', duration: 7, props: { items: ['Dowolne wymiary', 'Personalizacja materiałów', 'Integracja z WooCommerce'] } },
        { id: 'cta', type: 'cta', duration: 3, props: { text: 'foreachurl.app' } },
      ],
    };
    const r = videoConfigSchema.safeParse(spec);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.scenes[1]!.type).toBe('product-demo');
      expect(r.data.captions.enabled).toBe(true);
      expect(r.data.output.quality).toBe('high');
    }
  });

  it('accepts the bundled example project', () => {
    const doc = readJson(join(REPO, 'examples', 'demo-configurator-reel', 'project.json'));
    expect(videoConfigSchema.safeParse(doc).success).toBe(true);
  });

  it('fills defaults for format and platforms', () => {
    const c = videoConfigSchema.parse(minimalProject());
    expect(c.format).toEqual({ width: 1080, height: 1920, fps: 30 });
    expect(c.platforms).toEqual(['instagram', 'facebook']);
  });

  it('rejects absolute paths, parent traversal and non-https URLs in assets', () => {
    for (const source of ['C:\\videos\\a.mp4', '/etc/passwd.mp4', '../outside.mp4', 'http://example.com/a.mp4']) {
      const doc = minimalProject({ scenes: [{ id: 'd', type: 'product-demo', duration: 5, props: { source } }] });
      expect(videoConfigSchema.safeParse(doc).success, source).toBe(false);
    }
    const ok = minimalProject({ scenes: [{ id: 'd', type: 'product-demo', duration: 5, props: { source: 'https://cdn.example.com/a.mp4' } }] });
    expect(videoConfigSchema.safeParse(ok).success).toBe(true);
  });

  it('requires provenance for testimonials and statistics', () => {
    const t = minimalProject({ scenes: [{ id: 't', type: 'testimonial', duration: 4, props: { quote: 'Great', author: 'Ann' } }] });
    expect(videoConfigSchema.safeParse(t).success).toBe(false);
    const s = minimalProject({ scenes: [{ id: 's', type: 'statistics', duration: 4, props: { items: [{ value: 3, label: 'x' }] } }] });
    expect(videoConfigSchema.safeParse(s).success).toBe(false);
    const ok = minimalProject({ scenes: [{ id: 's', type: 'statistics', duration: 4, props: { items: [{ value: 3, label: 'x' }], provenance: 'Annual report 2025, p. 4' } }] });
    expect(videoConfigSchema.safeParse(ok).success).toBe(true);
  });

  it('requires a licence for music', () => {
    const doc = minimalProject({ audio: { music: { source: 'assets/m.mp3' } } });
    expect(videoConfigSchema.safeParse(doc).success).toBe(false);
  });

  it('rejects unknown scene types and invalid ids', () => {
    expect(videoConfigSchema.safeParse(minimalProject({ scenes: [{ id: 'x', type: 'slideshow', duration: 3, props: {} }] })).success).toBe(false);
    expect(videoConfigSchema.safeParse(minimalProject({ id: 'Bad Id' })).success).toBe(false);
  });

  it('accepts localized texts and rejects empty localized records', () => {
    const ok = minimalProject({ scenes: [{ id: 'h', type: 'hook', duration: 3, props: { text: { pl: 'Cześć', de: 'Grüß dich' } } }] });
    expect(videoConfigSchema.safeParse(ok).success).toBe(true);
    const bad = minimalProject({ scenes: [{ id: 'h', type: 'hook', duration: 3, props: { text: {} } }] });
    expect(videoConfigSchema.safeParse(bad).success).toBe(false);
  });
});

describe('other schemas', () => {
  it('validates bundled brand profiles', () => {
    for (const id of ['foreachurl', 'demo-studio']) {
      const r = brandProfileSchema.safeParse(readJson(join(REPO, 'plugins', 'reels', 'brands', id, 'brand.json')));
      expect(r.success, id).toBe(true);
    }
  });

  it('applies recording defaults including nested readiness and safety', () => {
    const r = recordingSchema.parse({ id: 'r', url: 'http://localhost:3000' });
    expect(r.readiness.network).toBe(true);
    expect(r.readiness.timeoutMs).toBe(45_000);
    expect(r.safety.blockMutatingRequests).toBe(true);
    expect(r.capture).toBe('screencast');
  });

  it('validates storyboards with sourced claims', () => {
    const sb = {
      projectId: 'p',
      objective: 'Demo',
      audience: 'Shops',
      platforms: ['instagram'],
      language: 'pl',
      concept: { title: 't', idea: 'i', hook: 'h' },
      scenes: [{ id: 'a', purpose: 'p', visual: 'v', duration: 3 }],
      claims: [{ claim: 'x', source: 'https://example.com' }],
    };
    expect(storyboardSchema.safeParse(sb).success).toBe(true);
    expect(storyboardSchema.safeParse({ ...sb, claims: [{ claim: 'x', source: '' }] }).success).toBe(false);
  });
});
