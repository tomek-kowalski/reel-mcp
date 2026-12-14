// Packs the Claude Desktop extension (.mcpb) for a platform.
//   node build/pack.ts [--target win32-x64|darwin-arm64|darwin-x64|linux-x64|all]
// Run "node build/build.ts" first. Output: desktop/releases/claude-reels-<version>-<target>.mcpb
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyPinnedBrowser } from './browser-bundle.ts';
import { repairTruncatedSignaturesIn } from './pe-repair.ts';
import { peFiles, signingConfig, signUnsignedIn, verifyFiles } from './signing.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string; dependencies: Record<string, string> };
const TARGETS: Record<string, { os: string; cpu: string; libc?: string; platform: string }> = {
  'win32-x64': { os: 'win32', cpu: 'x64', platform: 'win32' },
  'darwin-arm64': { os: 'darwin', cpu: 'arm64', platform: 'darwin' },
  'darwin-x64': { os: 'darwin', cpu: 'x64', platform: 'darwin' },
  'linux-x64': { os: 'linux', cpu: 'x64', libc: 'glibc', platform: 'linux' },
};
const RUNTIME = ['@remotion/renderer', 'playwright-core'];

function sh(cmd: string, args: string[], cwd: string): void {
  // npm is a .cmd shim on Windows and needs a shell (its arguments here are constants); node does not.
  const win = process.platform === 'win32' && cmd === 'npm';
  const r = win ? spawnSync([cmd, ...args].join(' '), { cwd, stdio: 'inherit', shell: true }) : spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed (${r.status})`);
}

export async function packTarget(name: string): Promise<string> {
  const t = TARGETS[name];
  if (!t) throw new Error(`Unknown target ${name}`);
  const signing = signingConfig(); // fails early when a release is not configured for signing
  for (const p of ['dist/server/index.js', 'dist/ui/studio.html', 'dist/remotion-bundle/index.html', 'dist/music/upbeat.m4a', 'icon.png']) {
    if (!existsSync(join(ROOT, p))) throw new Error(`Missing ${p}; run "node build/build.ts" first`);
  }
  const stage = join(ROOT, 'stage', name);
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  cpSync(join(ROOT, 'dist'), join(stage, 'dist'), { recursive: true });
  cpSync(join(ROOT, 'icon.png'), join(stage, 'icon.png'));
  const manifest = JSON.parse(readFileSync(join(ROOT, 'build', 'manifest.json'), 'utf8')) as Record<string, unknown> & { compatibility: { platforms: string[] } };
  manifest.version = pkg.version;
  manifest.compatibility.platforms = [t.platform];
  writeFileSync(join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  // Runtime dependencies only (native renderer binaries for the target platform).
  const deps = Object.fromEntries(RUNTIME.map((d) => [d, pkg.dependencies[d]!]));
  writeFileSync(join(stage, 'package.json'), JSON.stringify({ name: 'claude-reels-extension', version: pkg.version, private: true, type: 'module', dependencies: deps }, null, 2) + '\n');
  sh('npm', ['install', '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error', `--os=${t.os}`, `--cpu=${t.cpu}`, ...(t.libc ? [`--libc=${t.libc}`] : [])], stage);
  const compositor = join(stage, 'node_modules', '@remotion', `compositor-${t.os}-${t.cpu}${t.os === 'win32' ? '-msvc' : t.os === 'linux' ? '-gnu' : ''}`);
  if (!existsSync(compositor)) throw new Error(`Renderer binaries for ${name} were not installed (${compositor})`);
  rmSync(join(stage, 'package-lock.json'), { force: true });
  if (t.os === 'win32') {
    for (const f of repairTruncatedSignaturesIn(stage)) console.log(`repaired truncated signature entry: ${f.slice(stage.length + 1)}`);
    // The rendering browser ships inside the package: the first render downloads nothing.
    if (process.platform !== 'win32') throw new Error('The win32 package bundles the Windows browser and must be built on Windows');
    const b = copyPinnedBrowser(ROOT, join(ROOT, '.cache', 'downloads'), join(stage, 'browser'));
    mkdirSync(join(stage, 'licenses'), { recursive: true });
    if (b.license) cpSync(join(b.source, b.license), join(stage, 'licenses', 'chrome-headless-shell-LICENSE.txt'));
    cpSync(join(compositor, 'LICENSE.md'), join(stage, 'licenses', 'remotion-compositor-ffmpeg-LICENSE.md'));
    console.log(`bundled ${b.version}`);
    const server = manifest.server as { mcp_config: { env: Record<string, string> } };
    server.mcp_config.env.CLAUDE_REELS_BROWSER = '${__dirname}/browser/chrome-headless-shell.exe';
    // Run Chrome and FFmpeg from a copy in the data folder, so Claude Desktop can always update or
    // remove the extension folder (running programs lock their files on Windows).
    server.mcp_config.env.CLAUDE_REELS_RUN_FROM_DATA = '1';
    manifest.long_description = String(manifest.long_description).replace(/\n\nThe extension downloads[^\n]*$/, '\n\nEverything needed to make videos is included; nothing is downloaded on first use. Videos are made from your own materials; nothing is published automatically.');
    writeFileSync(join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  }
  if (signing.mode !== 'none' && t.os === 'win32') {
    console.log(`signing Windows executables in the package (${signing.mode})`);
    const { skipped } = await signUnsignedIn(stage, signing, join(ROOT, '.cache', 'signing'));
    const v = verifyFiles(peFiles(stage).filter((f) => !skipped.some((x) => x.file === f)), signing);
    if (!v.ok) throw new Error(`Signature verification failed:\n${v.problems.join('\n')}`);
  }
  const mcpb = join(ROOT, 'node_modules', '@anthropic-ai', 'mcpb', 'dist', 'cli', 'cli.js');
  sh(process.execPath, [mcpb, 'validate', join(stage, 'manifest.json')], ROOT);
  const outDir = join(ROOT, 'releases');
  mkdirSync(outDir, { recursive: true });
  const out = join(outDir, `claude-reels-${pkg.version}-${name}.mcpb`);
  rmSync(out, { force: true });
  sh(process.execPath, [mcpb, 'pack', stage, out], ROOT);
  console.log(`✓ ${out} (${(statSync(out).size / 1024 / 1024).toFixed(1)} MB)`);
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--target');
  const target = i > -1 ? process.argv[i + 1]! : 'win32-x64';
  for (const name of target === 'all' ? Object.keys(TARGETS) : [target]) await packTarget(name);
}
