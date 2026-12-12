import type { VideoConfig } from '../../schemas/src/index.ts';
import { Report } from './report.ts';

const LANG_KEY = /^[a-z]{2,3}(-[A-Z]{2})?$/;

/** True for `{ "pl": "...", "en": "..." }` objects. */
export function isLocalizedRecord(v: unknown): v is Record<string, string> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const entries = Object.entries(v);
  return entries.length > 0 && entries.every(([k, val]) => LANG_KEY.test(k) && typeof val === 'string');
}

export function pickLanguage(v: string | Record<string, string>, language: string, fallback?: string): string {
  if (typeof v === 'string') return v;
  const base = language.split('-')[0]!;
  const found = v[language] ?? v[base] ?? (fallback ? v[fallback] : undefined);
  if (found !== undefined) return found;
  throw new MissingTranslationError(language, Object.keys(v));
}

export class MissingTranslationError extends Error {
  readonly language: string;
  readonly available: string[];
  constructor(language: string, available: string[]) {
    super(`Missing "${language}" text (available: ${available.join(', ')})`);
    this.language = language;
    this.available = available;
  }
}

/** Deeply replaces localized records with the string for `language`. */
export function resolveLocalized<T>(value: T, language: string, fallback?: string): T {
  if (isLocalizedRecord(value)) return pickLanguage(value, language, fallback) as T;
  if (Array.isArray(value)) return value.map((v) => resolveLocalized(v, language, fallback)) as T;
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = resolveLocalized(v, language, fallback);
    return out as T;
  }
  return value;
}

export function variantLanguages(config: Pick<VideoConfig, 'language' | 'languages'>): string[] {
  const list = config.languages && config.languages.length > 0 ? config.languages : [config.language];
  return [...new Set(list)];
}

/** Reports localized texts lacking any of the variant languages. */
export function validateTranslations(config: VideoConfig, report: Report = new Report()): Report {
  const langs = variantLanguages(config);
  const walk = (v: unknown, path: string) => {
    if (isLocalizedRecord(v)) {
      for (const l of langs) {
        if (v[l] === undefined && v[l.split('-')[0]!] === undefined) {
          report.error('i18n.missing', `Missing "${l}" translation`, path, { available: Object.keys(v) });
        }
      }
      return;
    }
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (typeof v === 'object' && v !== null) for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
  };
  config.scenes.forEach((s, i) => walk(s, `scenes[${i}]`));
  walk(config.output.cover, 'output.cover');
  if (langs.length > 1) {
    // Plain strings are shown in every variant; flag them so untranslated copy is noticed.
    config.scenes.forEach((s, i) => {
      const texts = collectPlainTexts(s.props);
      if (texts.length > 0 && s.type !== 'custom') {
        report.warn('i18n.untranslated', `Scene "${s.id}" has text that is identical in all languages: ${texts.slice(0, 3).map((t) => JSON.stringify(t)).join(', ')}`, `scenes[${i}].props`);
      }
    });
  }
  for (const l of langs) {
    if (config.captions.enabled && config.captions.cues[l] === undefined && (config.audio.voiceover[l]?.segments.length ?? 0) === 0 && Object.keys(config.captions.cues).length > 0) {
      report.warn('i18n.captions-missing', `Captions have no "${l}" cues`, 'captions.cues');
    }
  }
  return report;
}

const TEXT_KEYS = new Set(['text', 'subtext', 'title', 'subtitle', 'eyebrow', 'name', 'tagline', 'caption', 'problem', 'solution', 'quote', 'label', 'button']);

function collectPlainTexts(v: unknown, key = ''): string[] {
  if (typeof v === 'string') return TEXT_KEYS.has(key) && /\p{L}{3,}/u.test(v) && !/^(https?:\/\/|www\.)|\.[a-z]{2,}$/i.test(v) ? [v] : [];
  if (Array.isArray(v)) return v.flatMap((x) => collectPlainTexts(x, key === 'items' ? 'text' : key));
  if (typeof v === 'object' && v !== null && !isLocalizedRecord(v)) {
    return Object.entries(v).flatMap(([k, x]) => collectPlainTexts(x, k));
  }
  return [];
}
