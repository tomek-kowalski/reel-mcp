import React from 'react';
import { Img } from 'remotion';
import { publicUrl, useFonts, useReel } from '../lib/context.tsx';

/** Brand logo for dark backgrounds (falls back to the company name). */
export const Logo: React.FC<{ width: number; source?: string | null; variant?: 'light' | 'primary' | 'icon'; style?: React.CSSProperties }> = ({ width, source, variant = 'light', style }) => {
  const { brand, assets } = useReel();
  const fonts = useFonts();
  const path = source ? (assets[source] ?? source) : variant === 'icon' ? brand.logos.icon : variant === 'primary' ? (brand.logos.primary ?? brand.logos.light) : (brand.logos.light ?? brand.logos.primary);
  const src = publicUrl(path ?? null);
  if (src) return <Img src={src} style={{ width, height: 'auto', objectFit: 'contain', display: 'block', ...style }} />;
  if (!brand.companyName) return null;
  return (
    <div data-reels-text="logo" data-text={brand.companyName} style={{ fontFamily: fonts.heading, fontWeight: 800, fontSize: width / 6, color: brand.colors.text, letterSpacing: '-0.02em', ...style }}>
      {brand.companyName}
    </div>
  );
};
