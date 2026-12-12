import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { videoConfigSchema } from '../../plugins/reels/schemas/src/index.ts';
import { applyOp, revise, undo } from '../../plugins/reels/core/src/revise.ts';
import { loadProject, outputFileNames, saveProject } from '../../plugins/reels/core/src/project.ts';
import { validateConfig } from '../../plugins/reels/core/src/validate-config.ts';
import { buildRenderProps } from '../../plugins/reels/core/src/render-props.ts';
import { loadBrand } from '../../plugins/reels/core/src/brand-store.ts';
import { validateRepository, frontmatter } from '../../plugins/reels/scripts/validate-manifests.ts';
import { cleanup, minimalProject, readJson, REPO, tempDir, writeJson } from '../helpers.ts';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach(cleanup));

function project(doc: Record<string, unknown> = minimalProject()): string {
  const dir = tempDir();
  dirs.push(dir);
  writeJson(join(dir, 'project.json'), doc);
  return dir;
}

const fourScenes = () =>
  minimalProject({
    languages: ['en', 'pl'],
    recordings: [{ id: 'demo', url: 'http://localhost:1' }],
    scenes: [
      { id: 'hook', type: 'hook', duration: 3, props: { text: { en: 'Hi', pl: 'Cześć' } }, transition: { type: 'fade', duration: 0.5 } },
      { id: 'demo', type: 'product-demo', duration: 12, props: { source: 'recordings/demo.mp4' } },
      { id: 'features', type: 'features', duration: 7, props: { items: [{ en: 'One', pl: 'Jeden' }] } },
      { id: 'cta', type: 'cta', duration: 3, props: { text: { en: 'Go', pl: 'Start' } } },
    ],
  });

describe('revision operations', () => {
  it('applies each operation to a copy', () => {
    const doc = fourScenes() as Record<string, unknown> & { scenes: Array<Record<string, unknown>> };
    expect(applyOp(doc, { op: 'set-duration', scene: 'hook', seconds: 2 }).doc.scenes[0]!.duration).toBe(2);
    expect(doc.scenes[0]!.duration).toBe(3);
    expect(applyOp(doc, { op: 'remove-scene', scene: 'features' }).doc.scenes.map((s) => s.id)).toEqual(['hook', 'demo', 'cta']);
    expect(applyOp(doc, { op: 'move-scene', scene: 'cta', to: 0 }).doc.scenes[0]!.id).toBe('cta');
    expect(applyOp(doc, { op: 'duplicate-scene', scene: 'hook', as: 'hook-2' }).doc.scenes[1]!.id).toBe('hook-2');
    const added = applyOp(doc, { op: 'add-scene', after: 'hook', scene: { id: 'logo', type: 'logo-reveal', duration: 2, props: {} } }).doc;
    expect(added.scenes[1]!.id).toBe('logo');
    expect((applyOp(doc, { op: 'set', path: 'scenes.demo.props.mockup', value: 'browser' }).doc.scenes[1]!.props as Record<string, unknown>).mockup).toBe('browser');
    const texts = applyOp(doc, { op: 'set-text', scene: 'cta', key: 'text', language: 'de', value: 'Los' }).doc.scenes[3]!.props as Record<string, unknown>;
    expect(texts.text).toEqual({ en: 'Go', pl: 'Start', de: 'Los' });
    expect(applyOp(doc, { op: 'set-energy', energy: 'dynamic' }).doc.energy).toBe('dynamic');
    expect(applyOp(doc, { op: 'set-background', scene: 'all', background: { type: 'solid', color: '#000000' } }).doc.scenes.every((s) => s.background)).toBe(true);
    expect(() => applyOp(doc, { op: 'remove-scene', scene: 'nope' })).toThrow(/not found/);
  });

  it('creates a 15-second version', () => {
    const doc = fourScenes();
    const r = applyOp(doc as never, { op: 'fit-duration', seconds: 15 });
    const c = videoConfigSchema.parse(r.doc);
    const total = c.scenes.reduce((s, x) => s + x.duration, 0) - 0.5;
    expect(total).toBeCloseTo(15, 3);
  });

  it('saves atomically with backups, keeps recordings, and undoes', () => {
    const dir = project(fourScenes());
    const r = revise(dir, [
      { op: 'set-duration', scene: 'hook', seconds: 2 },
      { op: 'set-text', scene: 'cta', key: 'text', language: 'en', value: 'Try it' },
    ]);
    expect(r.backup && existsSync(r.backup)).toBe(true);
    expect(r.preservedRecordings).toEqual(['recordings/demo.mp4']);
    expect(loadProject(dir).config.scenes[0]!.duration).toBe(2);
    expect(() => revise(dir, [{ op: 'set', path: 'scenes.hook.duration', value: -1 }])).toThrow(/invalid/);
    expect(loadProject(dir).config.scenes[0]!.duration).toBe(2);
    undo(dir);
    expect(loadProject(dir).config.scenes[0]!.duration).toBe(3);
    expect(readdirSync(join(dir, 'history')).some((f) => f.startsWith('undone.'))).toBe(true);
  });

  it('refuses to save an invalid project', () => {
    const dir = project();
    expect(() => saveProject(dir, { schemaVersion: 1, id: 'x' })).toThrow(/invalid/);
  });
});

describe('config validation', () => {
  it('passes a complete project and reports duration', () => {
    const dir = project();
    const r = validateConfig(dir);
    expect(r.report.errors).toEqual([]);
    expect(r.durationSeconds).toBeCloseTo(5.5, 5);
    expect(r.report.recommendations.map((x) => x.code)).toContain('duration.default-range');
  });

  it('reports empty template texts, missing recordings and narration without audio', () => {
    const dir = project(
      minimalProject({
        scenes: [
          { id: 'h', type: 'hook', duration: 3, props: { text: '' } },
          { id: 'd', type: 'product-demo', duration: 3, props: { source: 'recordings/x.mp4' } },
        ],
        audio: { voiceover: { en: { segments: [{ start: 0, text: 'Narration without a file' }] } } },
      }),
    );
    const codes = validateConfig(dir).report.errors.map((e) => e.code);
    expect(codes).toEqual(expect.arrayContaining(['text.empty', 'asset.missing', 'voiceover.no-audio']));
    expect(validateConfig(dir, { hasTts: true }).report.errors.map((e) => e.code)).not.toContain('voiceover.no-audio');
  });

  it('reports platform duration limits and unknown brands', () => {
    const dir = project(minimalProject({ brandProfile: 'missing-brand', scenes: [{ id: 'h', type: 'hook', duration: 2, props: { text: 'Hi' } }] }));
    const codes = validateConfig(dir).report.errors.map((e) => e.code);
    expect(codes).toEqual(expect.arrayContaining(['duration.too-short', 'brand.not-found']));
  });

  it('flags custom scenes without a registry', () => {
    const dir = project(minimalProject({ scenes: [{ id: 'c', type: 'custom', duration: 4, props: { component: 'Countdown' } }] }));
    expect(validateConfig(dir).report.errors.map((e) => e.code)).toContain('custom.no-registry');
    mkdirSync(join(dir, 'compositions'));
    writeFileSync(join(dir, 'compositions', 'index.tsx'), 'export const components = { Countdown };');
    expect(validateConfig(dir).report.errors.map((e) => e.code)).not.toContain('custom.no-registry');
  });

  it('reports invalid JSON as a schema failure', () => {
    const dir = tempDir();
    dirs.push(dir);
    writeFileSync(join(dir, 'project.json'), '{ "schemaVersion": 1, ');
    const r = validateConfig(dir);
    expect(r.config).toBeNull();
    expect(r.report.status()).toBe('failed');
  });
});

describe('render props and outputs', () => {
  it('builds per-language props with brand, staged files and captions', () => {
    const dir = project(fourScenes());
    const { config } = loadProject(dir);
    const b = loadBrand('demo-studio');
    const { props, staged } = buildRenderProps({ config, projectDir: dir, language: 'pl', brand: b.profile, brandDir: b.location.dir, media: {} });
    expect(props.language).toBe('pl');
    expect((props.scenes[0]!.props as { text: string }).text).toBe('Cześć');
    expect(props.brand.logos.light).toBe('brand/demo-studio/logo.svg');
    expect(staged.map((s) => s.publicPath)).toEqual(expect.arrayContaining(['brand/demo-studio/logo.svg', 'p/recordings/demo.mp4']));
    // hook→demo uses its own fade (0.5 s); the others get demo-studio's default slide (dynamic: 0.4 s).
    expect(props.durationInFrames).toBe((3 + 12 + 7 + 3) * 30 - 15 - 12 - 12);
    expect(validateConfig(dir).durationSeconds! * 30).toBeCloseTo(props.durationInFrames, 5);
    expect(props.safeZone.bottom).toBe(0.35);
    const only = buildRenderProps({ config, projectDir: dir, language: 'en', brand: null, brandDir: null, media: {}, onlyScene: 'features' }).props;
    expect(only.scenes).toHaveLength(1);
    expect(only.durationInFrames).toBe(210);
    expect(only.brand.id).toBe('neutral');
  });

  it('names outputs per language variant', () => {
    const c = videoConfigSchema.parse(minimalProject());
    expect(outputFileNames(c, 'en', false).video).toBe('reel.mp4');
    expect(outputFileNames(c, 'de', true)).toMatchObject({ video: 'reel-de.mp4', cover: 'cover-de.png', srt: 'subtitles-de.srt', instagram: 'instagram-de.txt' });
  });
});

describe('plugin and marketplace manifests', () => {
  it('validates the repository manifests, skills and agents', () => {
    expect(validateRepository(REPO)).toEqual([]);
  });

  it('declares the expected marketplace, plugin and namespaced skills', () => {
    const mp = readJson<{ name: string; plugins: Array<{ name: string; source: string }> }>(join(REPO, '.claude-plugin', 'marketplace.json'));
    expect(mp.name).toBe('foreachurl-reel-mcp-plugins');
    expect(mp.plugins[0]).toMatchObject({ name: 'reels', source: './plugins/reels' });
    const skills = readdirSync(join(REPO, 'plugins', 'reels', 'skills')).sort();
    expect(skills).toEqual(['brand', 'create', 'preview', 'record', 'render', 'revise', 'storyboard', 'validate']);
  });

  it('detects broken manifests', () => {
    const root = tempDir();
    dirs.push(root);
    writeJson(join(root, '.claude-plugin', 'marketplace.json'), { name: 'Bad Name', owner: {}, plugins: [] });
    expect(validateRepository(root).length).toBeGreaterThan(0);
    writeJson(join(root, '.claude-plugin', 'marketplace.json'), { name: 'ok', owner: { name: 'x' }, plugins: [{ name: 'p', source: './plugins/p' }] });
    writeJson(join(root, 'plugins', 'p', '.claude-plugin', 'plugin.json'), { name: 'other' });
    expect(validateRepository(root).join('\n')).toMatch(/does not match/);
  });

  it('parses skill frontmatter', () => {
    expect(frontmatter('---\nname: x\ndescription: "Hello: world"\n---\nbody')).toEqual({ name: 'x', description: 'Hello: world' });
    expect(frontmatter('no frontmatter')).toBeNull();
  });
});
