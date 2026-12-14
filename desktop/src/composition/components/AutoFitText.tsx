import React, { useMemo } from 'react';
import { measureText } from '@remotion/layout-utils';
import { useReel } from '../lib/context.tsx';

interface FitInput {
  text: string;
  width: number;
  height: number;
  min: number;
  max: number;
  fontFamily: string;
  fontWeight: number;
  lineHeight: number;
  letterSpacingEm: number;
  uppercase: boolean;
  maxLines?: number;
}

function measure(word: string, size: number, i: FitInput): number {
  return measureText({
    text: word,
    fontFamily: i.fontFamily,
    fontSize: size,
    fontWeight: i.fontWeight,
    letterSpacing: `${i.letterSpacingEm}em`,
    textTransform: i.uppercase ? 'uppercase' : 'none',
    validateFontIsLoaded: false,
  }).width;
}

/** Number of lines a word wider than the box takes when the browser breaks it (overflow-wrap). */
function brokenWordLines(word: string, size: number, i: FitInput): number {
  let lines = 1;
  let start = 0;
  for (let end = 1; end <= word.length; end++) {
    if (measure(word.slice(start, end), size, i) > i.width) {
      if (end - 1 === start) return Infinity; // a single letter does not fit
      lines++;
      start = end - 1;
    }
  }
  return lines;
}

/**
 * Largest size at which the text wraps into the box. Measured with real fonts in the browser.
 * Words are kept whole whenever possible; only when a single word (e.g. a long German compound)
 * is wider than the box even at the smallest size is it broken across lines, exactly as the
 * element's CSS (overflow-wrap: break-word) does, and `broken` is set.
 */
export function fitTextToBox(i: FitInput): { fontSize: number; lines: number; overflow: boolean; broken: boolean } {
  const words = i.text.split(/\s+/).filter(Boolean);
  const fits = (size: number, breakWords: boolean): { ok: boolean; lines: number } => {
    const space = measure(' ', size, i);
    let lines = 1;
    let lineWidth = 0;
    for (const w of words) {
      const ww = measure(w, size, i);
      if (ww > i.width) {
        if (!breakWords) return { ok: false, lines: Infinity };
        const extra = brokenWordLines(w, size, i);
        if (!Number.isFinite(extra)) return { ok: false, lines: Infinity };
        lines += (lineWidth === 0 ? 0 : 1) + extra - 1;
        lineWidth = i.width; // the last piece is treated as a full line
        continue;
      }
      if (lineWidth === 0) lineWidth = ww;
      else if (lineWidth + space + ww <= i.width) lineWidth += space + ww;
      else {
        lines++;
        lineWidth = ww;
      }
    }
    const ok = lines * size * i.lineHeight <= i.height && (i.maxLines === undefined || lines <= i.maxLines);
    return { ok, lines };
  };
  const search = (breakWords: boolean): { fontSize: number; lines: number } | null => {
    let lo = i.min;
    let hi = i.max;
    if (fits(hi, breakWords).ok) return { fontSize: hi, lines: fits(hi, breakWords).lines };
    if (!fits(lo, breakWords).ok) return null;
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (fits(mid, breakWords).ok) lo = mid;
      else hi = mid;
    }
    return { fontSize: lo, lines: fits(lo, breakWords).lines };
  };
  const whole = search(false);
  if (whole) return { ...whole, overflow: false, broken: false };
  const broken = search(true);
  if (broken) return { ...broken, overflow: false, broken: true };
  return { fontSize: i.min, lines: fits(i.min, true).lines, overflow: true, broken: false };
}

/**
 * Text that shrinks to fit its box. Longer Polish/German translations get a smaller size instead
 * of overflowing; when even `min` does not fit, the element is flagged (data-overflow) and the
 * layout probe reports it to validation.
 */
export const AutoFitText: React.FC<{
  text: string;
  probeKey: string;
  width: number;
  height: number;
  max: number;
  min?: number;
  heading?: boolean;
  lineHeight?: number;
  maxLines?: number;
  align?: 'left' | 'center' | 'right';
  color?: string;
  weight?: number;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}> = ({ text, probeKey, width, height, max, min = 36, heading = true, lineHeight = 1.08, maxLines, align = 'center', color, weight, style, children }) => {
  const { brand, typography, language } = useReel();
  const font = heading ? brand.headingFont : brand.bodyFont;
  const family = (heading ? typography.headingFont : typography.bodyFont) ?? font.family;
  const fontFamily = family === 'system-ui' ? font.fallback : `"${family}", ${font.fallback}`;
  const fontWeight = weight ?? (heading ? (typography.headingWeight ?? font.weight) : font.weight);
  const uppercase = heading && (typography.uppercaseHeadings ?? brand.uppercaseHeadings);
  const scaledMax = Math.round(max * typography.scale);
  const fit = useMemo(
    () =>
      fitTextToBox({ text, width, height, min: Math.min(min, scaledMax), max: scaledMax, fontFamily, fontWeight, lineHeight, letterSpacingEm: heading ? brand.letterSpacing : 0, uppercase, maxLines }),
    [text, width, height, min, scaledMax, fontFamily, fontWeight, lineHeight, heading, brand.letterSpacing, uppercase, maxLines],
  );
  return (
    <div
      lang={language}
      data-reels-text={probeKey}
      data-overflow={fit.overflow ? 'true' : 'false'}
      data-font-size={fit.fontSize}
      data-text={text}
      style={{
        width,
        maxHeight: height,
        fontFamily,
        fontWeight,
        fontSize: fit.fontSize,
        lineHeight,
        letterSpacing: heading ? `${brand.letterSpacing}em` : undefined,
        textTransform: uppercase ? 'uppercase' : undefined,
        textAlign: align,
        color: color ?? brand.colors.text,
        overflowWrap: 'break-word',
        hyphens: 'auto',
        textWrap: 'balance',
        ...style,
      }}
    >
      {children ?? text}
    </div>
  );
};
