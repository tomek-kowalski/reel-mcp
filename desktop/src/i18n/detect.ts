import type { Lang } from './messages.ts';

const STOPWORDS: Record<Lang, string[]> = {
  pl: ['i', 'w', 'na', 'z', 'do', 'się', 'nie', 'że', 'jest', 'to', 'dla', 'nasze', 'nasz', 'naszej', 'przygotuj', 'zrób', 'rolkę', 'rolka', 'zdjęcia', 'oraz', 'jak', 'po', 'od', 'firmy', 'wykorzystaj', 'promującą', 'załączone', 'mebli', 'meble'],
  en: ['the', 'and', 'a', 'an', 'to', 'of', 'for', 'with', 'our', 'make', 'create', 'reel', 'video', 'photos', 'is', 'on', 'in', 'please', 'use', 'new', 'attached', 'promoting', 'this', 'it'],
  de: ['und', 'der', 'die', 'das', 'ein', 'eine', 'mit', 'für', 'unsere', 'unser', 'erstelle', 'mach', 'video', 'fotos', 'ist', 'auf', 'im', 'zu', 'bitte', 'neue', 'neuen', 'nicht', 'den', 'dem', 'von'],
};

/**
 * Detects pl/en/de from a short instruction. Diacritics are strong signals; otherwise
 * stopword hits decide; ties fall back to `fallback`.
 */
export function detectLanguage(text: string, fallback: Lang = 'en'): Lang {
  const lower = text.toLowerCase();
  const score: Record<Lang, number> = { pl: 0, en: 0, de: 0 };
  score.pl += (lower.match(/[ąćęłńśźż]/g) ?? []).length * 3;
  score.de += (lower.match(/[äöüß]/g) ?? []).length * 3;
  const words = lower.split(/[^\p{L}]+/u).filter(Boolean);
  for (const w of words) {
    for (const l of Object.keys(STOPWORDS) as Lang[]) if (STOPWORDS[l].includes(w)) score[l] += 1;
  }
  const best = (Object.keys(score) as Lang[]).sort((a, b) => score[b] - score[a]);
  if (score[best[0]!] === 0 || score[best[0]!] === score[best[1]!]) return fallback;
  return best[0]!;
}
