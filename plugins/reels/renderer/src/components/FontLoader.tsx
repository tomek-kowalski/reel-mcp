import { useEffect, useState } from 'react';
import { loadFont } from '@remotion/fonts';
import { continueRender, delayRender } from 'remotion';
import type { ResolvedFont } from '../../../schemas/src/render-props.ts';
import { publicUrl } from '../lib/context.tsx';

/**
 * Loads brand font files and blocks rendering (delayRender) until they are available, so text
 * measurement in AutoFitText uses the real font metrics. Returns true once fonts are ready.
 */
export function useBrandFonts(fonts: ResolvedFont[]): boolean {
  const withFiles = fonts.filter((f) => f.src);
  const key = withFiles.map((f) => `${f.family}|${f.src}|${f.weight}`).join(';');
  const [ready, setReady] = useState(withFiles.length === 0);
  const [handle] = useState(() => (withFiles.length > 0 ? delayRender(`Loading fonts ${key}`) : null));
  useEffect(() => {
    if (withFiles.length === 0) return;
    let cancelled = false;
    Promise.all(
      withFiles.map((f) =>
        loadFont({ family: f.family, url: publicUrl(f.src)!, weight: String(f.weight) }).catch((err: unknown) => {
          // Fall back to the system stack; validation flags the missing font file.
          console.warn(`[reels:font] Could not load ${f.family}: ${String(err)}`);
        }),
      ),
    ).then(() => {
      if (cancelled) return;
      setReady(true);
      if (handle !== null) continueRender(handle);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return ready;
}
