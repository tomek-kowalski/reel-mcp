import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { videoConfigSchema } from '../../plugins/reels/schemas/src/index.ts';
import { editBrand, findBrand, listBrands, loadBrand, saveBrand, selectBrand, selectedBrand, validateBrand } from '../../plugins/reels/core/src/brand-store.ts';
import { isLocalizedRecord, MissingTranslationError, pickLanguage, resolveLocalized, validateTranslations, variantLanguages } from '../../plugins/reels/core/src/localize.ts';
import { estimateTextWidth, fitFontSize, hyphenateLongWords, wrapText } from '../../plugins/reels/core/src/text-fit.ts';
import { cleanup, minimalProject, tempDir } from '../helpers.ts';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach(cleanup));

function env(): { cwd: string; env: NodeJS.ProcessEnv } {
  const cwd = tempDir();
  const home = tempDir();
  dirs.push(cwd, home);
  return { cwd, env: { REELS_HOME: home } as NodeJS.ProcessEnv };
}

const profile = (id: string, extra: Record<string, unknown> = {}) => ({ id, companyName: `Co ${id}`, colors: { primary: '#112233', secondary: '#445566' }, ...extra });

describe('brand profiles', () => {
  it('lists bundled profiles and prefers project over user over bundled', () => {
    const { cwd, env: e } = env();
    expect(listBrands(cwd, e).map((b) => b.id)).toEqual(expect.arrayContaining(['foreachurl', 'demo-studio']));
    saveBrand(profile('demo-studio', { companyName: 'User override' }), 'user', cwd, e);
    expect(findBrand('demo-studio', cwd, e)!.scope).toBe('user');
    saveBrand(profile('demo-studio', { companyName: 'Project override' }), 'project', cwd, e);
    const b = loadBrand('demo-studio', cwd, e);
    expect(b.location.scope).toBe('project');
    expect(b.profile.companyName).toBe('Project override');
  });

  it('selects a default brand per project or user', () => {
    const { cwd, env: e } = env();
    expect(selectedBrand(cwd, e)).toBeNull();
    selectBrand('foreachurl', 'user', cwd, e);
    expect(selectedBrand(cwd, e)).toBe('foreachurl');
    selectBrand('demo-studio', 'project', cwd, e);
    expect(selectedBrand(cwd, e)).toBe('demo-studio');
    expect(() => selectBrand('missing', 'user', cwd, e)).toThrow(/not found/);
  });

  it('edits by dotted path with validation and protects bundled profiles', () => {
    const { cwd, env: e } = env();
    saveBrand(profile('acme'), 'user', cwd, e);
    editBrand('acme', 'colors.accent', '#ff0000', cwd, e);
    expect(loadBrand('acme', cwd, e).profile.colors.accent).toBe('#ff0000');
    expect(() => editBrand('acme', 'colors.primary', 'not-a-color', cwd, e)).toThrow();
    expect(loadBrand('acme', cwd, e).profile.colors.primary).toBe('#112233');
    expect(() => editBrand('foreachurl', 'companyName', 'X', cwd, e)).toThrow(/read-only/);
  });

  it('validates referenced files', () => {
    const { cwd, env: e } = env();
    const loc = saveBrand(profile('acme', { logos: { light: 'logo.svg' } }), 'user', cwd, e);
    expect(validateBrand(loc).errors.map((x) => x.code)).toContain('brand.asset-missing');
    writeFileSync(join(loc.dir, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect(validateBrand(loc).errors).toHaveLength(0);
  });

  it('reports invalid JSON clearly', () => {
    const { cwd, env: e } = env();
    const dir = join(cwd, '.reels', 'brands', 'broken');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'brand.json'), '{ nope');
    expect(() => loadBrand('broken', cwd, e)).toThrow(/Cannot read/);
    expect(existsSync(join(dir, 'brand.json'))).toBe(true);
  });
});

describe('multilingual texts', () => {
  it('detects localized records', () => {
    expect(isLocalizedRecord({ pl: 'a', en: 'b' })).toBe(true);
    expect(isLocalizedRecord({ 'pt-BR': 'a' })).toBe(true);
    expect(isLocalizedRecord({ source: 'a.mp4' })).toBe(false);
    expect(isLocalizedRecord({ pl: 1 })).toBe(false);
  });

  it('resolves nested texts per language with fallback', () => {
    const props = { text: { pl: 'Cześć', en: 'Hi', de: 'Hallo' }, items: [{ pl: 'Dąb', en: 'Oak' }, 'Fixed'], source: 'recordings/x.mp4' };
    expect(resolveLocalized(props, 'pl')).toEqual({ text: 'Cześć', items: ['Dąb', 'Fixed'], source: 'recordings/x.mp4' });
    expect(resolveLocalized(props, 'de', 'en')).toEqual({ text: 'Hallo', items: ['Oak', 'Fixed'], source: 'recordings/x.mp4' });
    expect(pickLanguage({ de: 'x' }, 'de-AT')).toBe('x');
    expect(() => pickLanguage({ pl: 'x' }, 'en')).toThrow(MissingTranslationError);
  });

  it('keeps Unicode intact (Polish, German, emoji)', () => {
    const text = 'Zażółć gęślą jaźń — Größe ändern 🚀';
    expect(resolveLocalized({ t: { pl: text } }, 'pl').t).toBe(text);
  });

  it('reports missing translations for every variant language', () => {
    const c = videoConfigSchema.parse(
      minimalProject({
        language: 'pl',
        languages: ['pl', 'en', 'de'],
        scenes: [{ id: 'h', type: 'hook', duration: 3, props: { text: { pl: 'Cześć', en: 'Hi' } } }],
      }),
    );
    expect(variantLanguages(c)).toEqual(['pl', 'en', 'de']);
    const r = validateTranslations(c);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]!.message).toContain('"de"');
  });

  it('warns about plain texts shared by all variants', () => {
    const c = videoConfigSchema.parse(minimalProject({ languages: ['en', 'pl'] }));
    expect(validateTranslations(c).warnings.map((w) => w.code)).toContain('i18n.untranslated');
  });
});

describe('translation-aware layout', () => {
  it('estimates German and Polish wider than English', () => {
    const s = 'Konfigurator';
    expect(estimateTextWidth(s, 100, 'de')).toBeGreaterThan(estimateTextWidth(s, 100, 'en'));
    expect(estimateTextWidth(s, 100, 'pl')).toBeGreaterThan(estimateTextWidth(s, 100, 'en'));
  });

  it('shrinks longer translations to fit the same box', () => {
    const box = { width: 700, height: 300 };
    const en = fitFontSize('Design your furniture in 3D', box, { min: 40, max: 110, language: 'en' });
    const de = fitFontSize('Gestalten Sie Ihre Möbel individuell in 3D', box, { min: 40, max: 110, language: 'de' });
    expect(en.fits && de.fits).toBe(true);
    expect(de.fontSize).toBeLessThan(en.fontSize);
  });

  it('flags compound words that cannot wrap and hyphenates them', () => {
    const word = 'Donaudampfschifffahrtsgesellschaftskapitänsmütze';
    const r = fitFontSize(word, { width: 880, height: 400 }, { min: 60, max: 100, language: 'de' });
    expect(r.wordTooLong).toBe(true);
    const h = hyphenateLongWords(word, 14);
    expect(h).toContain('­');
    expect(h.replaceAll('­', '')).toBe(word);
  });

  it('wraps greedily at word boundaries', () => {
    const lines = wrapText('one two three four five six seven', 50, 400, 'en');
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(' ')).toBe('one two three four five six seven');
  });
});
