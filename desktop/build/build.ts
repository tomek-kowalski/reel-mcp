// Builds everything the extension ships, into dist/:
//   dist/server/index.js     bundled MCP server (Node ESM)
//   dist/ui/studio.html      single-file chat view
//   dist/remotion-bundle/    prebuilt video compositions (no webpack needed at runtime)
//   dist/music/*.m4a         royalty-free generated background music
//   dist/icon.png            extension icon
//   node build/build.ts [--skip-remotion] [--skip-music]
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { synthesize, toWav, type Mood } from '../src/creative/music-synth.ts';
import { encodePng } from '../src/validation/png.ts';
import { ffmpeg } from '../src/validation/ffmpeg.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const args = new Set(process.argv.slice(2));
const step = (s: string) => console.log(`\n▸ ${s}`);

async function buildServer(): Promise<void> {
  step('server');
  await build({
    entryPoints: [join(ROOT, 'src', 'mcp', 'index.ts')],
    outfile: join(DIST, 'server', 'index.js'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    sourcemap: false,
    minify: false,
    legalComments: 'none',
    // Native binaries and dynamic requires stay in node_modules.
    external: ['@remotion/renderer', 'playwright-core', '@remotion/compositor-*'],
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
    logLevel: 'warning',
  });
}

async function buildInstallerHelper(): Promise<void> {
  step('installer helper');
  await build({ entryPoints: [join(ROOT, 'src', 'installer', 'configure.ts')], outfile: join(DIST, 'installer', 'configure.mjs'), bundle: true, platform: 'node', format: 'esm', target: 'node20', logLevel: 'warning' });
}

async function buildUi(): Promise<void> {
  step('chat view');
  const r = await build({ entryPoints: [join(ROOT, 'src', 'ui', 'studio.ts')], bundle: true, platform: 'browser', format: 'iife', target: 'es2022', minify: true, write: false, legalComments: 'none', logLevel: 'warning' });
  const js = r.outputFiles[0]!.text.replace(/<\/script/gi, '<\\/script');
  const html = readFileSync(join(ROOT, 'src', 'ui', 'studio.html'), 'utf8').replace('/*__STUDIO_SCRIPT__*/', () => js);
  mkdirSync(join(DIST, 'ui'), { recursive: true });
  writeFileSync(join(DIST, 'ui', 'studio.html'), html);
  console.log(`  studio.html ${(html.length / 1024).toFixed(0)} KiB`);
}

async function buildRemotion(): Promise<void> {
  step('video compositions (Remotion bundle)');
  const { bundle } = await import('@remotion/bundler');
  const out = join(DIST, 'remotion-bundle');
  rmSync(out, { recursive: true, force: true });
  const emptyPublic = join(tmpdir(), 'claude-reels-empty-public');
  mkdirSync(emptyPublic, { recursive: true });
  await bundle({ entryPoint: join(ROOT, 'src', 'composition', 'index.ts'), outDir: out, publicDir: emptyPublic, enableCaching: false, webpackOverride: (c) => ({ ...c, devtool: false }) });
  console.log(`  ${out}`);
}

async function buildMusic(): Promise<void> {
  step('music');
  const dir = join(DIST, 'music');
  mkdirSync(dir, { recursive: true });
  for (const mood of ['calm', 'upbeat', 'elegant'] as Mood[]) {
    const wav = join(tmpdir(), `claude-reels-${mood}.wav`);
    writeFileSync(wav, toWav(synthesize(mood)));
    await ffmpeg(['-y', '-i', wav, '-c:a', 'aac', '-b:a', '160k', '-f', 'mp4', join(dir, `${mood}.m4a`)]);
    rmSync(wav, { force: true });
    console.log(`  ${mood}.m4a`);
  }
}

/** 512×512 icon: rounded gradient square with a play triangle and a film frame. */
function buildIcon(): void {
  step('icon');
  const S = 512;
  const data = new Uint8Array(S * S * 4);
  const r = 110;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const cx = Math.min(Math.max(x, r), S - r);
      const cy = Math.min(Math.max(y, r), S - r);
      const inside = (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
      if (!inside) continue;
      const t = (x + y) / (2 * S);
      let R = 236 - 60 * t;
      let G = 110 - 40 * t;
      let B = 80 + 90 * t;
      // play triangle
      const px = x - 200;
      const py = y - 256;
      if (px >= 0 && px <= 150 && Math.abs(py) <= (150 - px) * 0.62) [R, G, B] = [255, 255, 255];
      // vertical frame bars (reel format)
      if ((x > 120 && x < 138) || (x > 374 && x < 392)) if (y > 96 && y < 416) [R, G, B] = [255, 240, 230];
      data.set([R, G, B, 255].map(Math.round), i);
    }
  }
  writeFileSync(join(ROOT, 'icon.png'), encodePng({ width: S, height: S, data }));
}

async function main(): Promise<void> {
  mkdirSync(DIST, { recursive: true });
  await buildServer();
  await buildUi();
  await buildInstallerHelper();
  if (!args.has('--skip-remotion') || !existsSync(join(DIST, 'remotion-bundle', 'index.html'))) await buildRemotion();
  if (!args.has('--skip-music') || !existsSync(join(DIST, 'music', 'upbeat.m4a'))) await buildMusic();
  buildIcon();
  console.log('\n✓ build complete');
}

await main();
