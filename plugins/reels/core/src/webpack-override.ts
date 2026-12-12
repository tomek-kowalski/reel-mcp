import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import type { WebpackOverrideFn } from '@remotion/bundler';
import { enginePath } from './paths.ts';

/**
 * Lets custom compositions in a project folder (which has no node_modules) import remotion,
 * react and the engine's public API via "@reels/renderer". Used by bundling and by Studio.
 */
export function reelsWebpackOverride(root: string = enginePath()): WebpackOverrideFn {
  const req = createRequire(pathToFileURL(join(root, 'package.json')));
  const pkgDir = (name: string) => dirname(req.resolve(`${name}/package.json`));
  return (config) => ({
    ...config,
    resolve: {
      ...config.resolve,
      modules: [...(config.resolve?.modules ?? ['node_modules']), join(root, 'node_modules')],
      alias: {
        ...(config.resolve?.alias as Record<string, string> | undefined),
        '@reels/renderer': join(root, 'renderer', 'src', 'public-api.ts'),
        remotion: pkgDir('remotion'),
        react: pkgDir('react'),
        'react-dom': pkgDir('react-dom'),
      },
    },
  });
}
