import { copyFileSync, existsSync, linkSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { StagedFile } from './render-props.ts';
import { enginePath, toPosix } from './paths.ts';
import { reelsWebpackOverride } from './webpack-override.ts';

/** Places staged files into the public dir using hard links when possible (no copies of big recordings). */
export function stagePublicDir(publicDir: string, files: StagedFile[]): void {
  mkdirSync(publicDir, { recursive: true });
  for (const f of files) {
    if (/^https:\/\//.test(f.publicPath)) continue;
    const target = join(publicDir, ...f.publicPath.split('/'));
    mkdirSync(dirname(target), { recursive: true });
    if (existsSync(target)) {
      const a = statSync(target);
      const b = statSync(f.file);
      if (a.size === b.size && a.mtimeMs >= b.mtimeMs) continue;
      rmSync(target, { force: true });
    }
    try {
      linkSync(f.file, target);
    } catch {
      copyFileSync(f.file, target);
    }
  }
}

/** Entry for projects with custom compositions: registers them, then the engine root. */
export function writeCustomEntry(projectDir: string, cacheDir: string): string | null {
  const registry = join(projectDir, 'compositions', 'index.tsx');
  if (!existsSync(registry)) return null;
  mkdirSync(cacheDir, { recursive: true });
  const entry = join(cacheDir, 'entry.tsx');
  const imp = (p: string) => JSON.stringify(toPosix(p));
  writeFileSync(
    entry,
    [
      `import { registerRoot } from 'remotion';`,
      `import { registerCustomComponents } from ${imp(enginePath('renderer', 'src', 'custom-registry.ts'))};`,
      `import { Root } from ${imp(enginePath('renderer', 'src', 'Root.tsx'))};`,
      `import { components } from ${imp(registry)};`,
      '',
      'registerCustomComponents(components);',
      'registerRoot(Root);',
      '',
    ].join('\n'),
    'utf8',
  );
  return entry;
}

export interface BundleOptions {
  projectDir: string;
  publicDir: string;
  outDir: string;
  onProgress?: (percent: number) => void;
}

/** Bundles the Remotion project (engine root + optional custom compositions). */
export async function bundleProject(opts: BundleOptions): Promise<string> {
  const { bundle } = await import('@remotion/bundler');
  const cacheDir = join(opts.projectDir, '.cache');
  const entryPoint = writeCustomEntry(opts.projectDir, cacheDir) ?? enginePath('renderer', 'src', 'index.ts');
  return bundle({
    entryPoint,
    publicDir: opts.publicDir,
    outDir: opts.outDir,
    rootDir: enginePath(),
    onProgress: opts.onProgress,
    enableCaching: true,
    webpackOverride: reelsWebpackOverride(),
  });
}
