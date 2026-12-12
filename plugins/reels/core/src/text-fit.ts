/**
 * Language-aware text layout heuristics used before rendering. The authoritative check runs
 * in the browser (renderer AutoFitText + layout probe); these estimates catch obvious
 * problems, such as long German compounds that cannot wrap, without starting Chrome.
 */

/** Average glyph width as a fraction of the font size, per language (bold sans-serif). */
const CHAR_WIDTH: Record<string, number> = { en: 0.56, pl: 0.58, de: 0.6 };

export function charWidthFactor(language: string): number {
  return CHAR_WIDTH[language.split('-')[0]!] ?? 0.58;
}

export function estimateTextWidth(text: string, fontSize: number, language: string, uppercase = false): number {
  const factor = charWidthFactor(language) * (uppercase ? 1.12 : 1);
  let units = 0;
  for (const ch of text) {
    if (/\s/.test(ch)) units += 0.32;
    else if (/[ilI.,:;'!|]/.test(ch)) units += 0.45;
    else if (/[mwMWŁŚŻŹĆÄÖÜ@]/.test(ch)) units += 1.35;
    else units += 1;
  }
  return units * fontSize * factor;
}

/** Greedy word wrap; returns the lines. Words wider than maxWidth stay on their own line. */
export function wrapText(text: string, fontSize: number, maxWidth: number, language: string, uppercase = false): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (estimateTextWidth(candidate, fontSize, language, uppercase) <= maxWidth || !line) line = candidate;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export interface FitResult {
  fontSize: number;
  lines: number;
  fits: boolean;
  /** The longest word does not fit even at the minimum size. */
  wordTooLong: boolean;
}

/** Largest font size between min and max for which the text fits the box. */
export function fitFontSize(
  text: string,
  box: { width: number; height: number },
  opts: { min: number; max: number; lineHeight?: number; maxLines?: number; language: string; uppercase?: boolean },
): FitResult {
  const lh = opts.lineHeight ?? 1.15;
  const longest = text.split(/\s+/).reduce((a, b) => (b.length > a.length ? b : a), '');
  for (let size = opts.max; size >= opts.min; size -= 2) {
    const lines = wrapText(text, size, box.width, opts.language, opts.uppercase);
    const tooWide = estimateTextWidth(longest, size, opts.language, opts.uppercase) > box.width;
    const tall = lines.length * size * lh > box.height;
    const many = opts.maxLines !== undefined && lines.length > opts.maxLines;
    if (!tooWide && !tall && !many) return { fontSize: size, lines: lines.length, fits: true, wordTooLong: false };
  }
  const lines = wrapText(text, opts.min, box.width, opts.language, opts.uppercase).length;
  return {
    fontSize: opts.min,
    lines,
    fits: false,
    wordTooLong: estimateTextWidth(longest, opts.min, opts.language, opts.uppercase) > box.width,
  };
}

/** Soft hyphenation points for long compounds (German/Polish) using a simple syllable rule. */
export function hyphenateLongWords(text: string, maxChars = 14): string {
  return text
    .split(' ')
    .map((word) => {
      if (word.length <= maxChars) return word;
      const parts: string[] = [];
      let rest = word;
      while (rest.length > maxChars) {
        let cut = maxChars;
        // Prefer cutting after a vowel followed by a consonant.
        for (let i = maxChars; i > 4; i--) {
          if (/[aeiouyäöüąęó]/i.test(rest[i - 1]!) && /[^aeiouyäöüąęó]/i.test(rest[i]!)) {
            cut = i;
            break;
          }
        }
        parts.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      parts.push(rest);
      return parts.join('­');
    })
    .join(' ');
}
