import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_ROOT } from '../deps/paths.ts';

let cached: string | null = null;

/** The single-file chat view (built by build/build.ts into ui/studio.html). */
export function viewHtml(): string {
  if (cached) return cached;
  for (const p of [join(APP_ROOT, 'ui', 'studio.html'), join(APP_ROOT, 'dist', 'ui', 'studio.html')]) {
    if (existsSync(p)) return (cached = readFileSync(p, 'utf8'));
  }
  return '<!doctype html><html><body><p>Claude Reels view is missing — reinstall the extension.</p></body></html>';
}
