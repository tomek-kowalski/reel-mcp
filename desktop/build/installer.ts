// Builds the Windows installer Claude-Reels-Setup-x64.exe (Inno Setup).
//   node build/installer.ts            (run "node build/build.ts" first)
// Stages: app (server, view, compositions, music, runtime node_modules for win32-x64),
// runtime/node.exe (official build, SHA-256 verified), browser/ (Chrome Headless Shell pinned by
// Remotion), licenses, icon. Output: desktop/releases/Claude-Reels-Setup-x64.exe + SHA256SUMS.txt
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../src/validation/png.ts';
import { peFiles, signingConfig, signUnsignedIn, verifyFiles } from './signing.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STAGE = join(ROOT, 'stage', 'installer');
const CACHE = join(ROOT, '.cache', 'downloads');
const OUT = join(ROOT, 'releases');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string; dependencies: Record<string, string> };
/** Node.js runtime shipped with the extension (LTS, pinned). */
export const NODE_VERSION = '24.24.0';
const step = (s: string) => console.log(`\n▸ ${s}`);
const sha256 = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

function sh(cmd: string, args: string[], cwd: string, shell = false): void {
  const r = shell ? spawnSync([cmd, ...args].join(' '), { cwd, stdio: 'inherit', shell: true }) : spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed (${r.status})`);
}

async function download(url: string, file: string): Promise<void> {
  if (existsSync(file)) return;
  mkdirSync(dirname(file), { recursive: true });
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed ${url}: ${res.status}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

async function stageNode(): Promise<void> {
  step(`Node.js ${NODE_VERSION} (win-x64)`);
  const name = `node-v${NODE_VERSION}-win-x64`;
  const zip = join(CACHE, `${name}.zip`);
  await download(`https://nodejs.org/dist/v${NODE_VERSION}/${name}.zip`, zip);
  const sums = await (await fetch(`https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt`)).text();
  const expected = new RegExp(`^([0-9a-f]{64})\\s+${name}\\.zip$`, 'm').exec(sums)?.[1];
  if (!expected || expected !== sha256(zip)) {
    rmSync(zip, { force: true });
    throw new Error('Node.js download does not match the official SHA-256 checksum');
  }
  const tmp = join(tmpdir(), `claude-reels-node-${Date.now()}`);
  mkdirSync(tmp, { recursive: true });
  // Windows' own bsdtar (Git's GNU tar would read 'E:' as a remote host).
  const tar = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  sh(tar, ['-xf', zip, '-C', tmp, `${name}/node.exe`, `${name}/LICENSE`], ROOT);
  mkdirSync(join(STAGE, 'runtime'), { recursive: true });
  cpSync(join(tmp, name, 'node.exe'), join(STAGE, 'runtime', 'node.exe'));
  cpSync(join(tmp, name, 'LICENSE'), join(STAGE, 'licenses', 'node-LICENSE.txt'));
  rmSync(tmp, { recursive: true, force: true });
  console.log(`  verified ${expected.slice(0, 16)}…`);
}

function stageApp(): void {
  step('application');
  const app = join(STAGE, 'app');
  cpSync(join(ROOT, 'dist'), join(app, 'dist'), { recursive: true });
  const deps = Object.fromEntries(['@remotion/renderer', 'playwright-core'].map((d) => [d, pkg.dependencies[d]!]));
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'claude-reels-app', version: pkg.version, private: true, type: 'module', dependencies: deps }, null, 2));
  sh('npm', ['install', '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error', '--os=win32', '--cpu=x64'], app, true);
  rmSync(join(app, 'package-lock.json'), { force: true });
  if (!existsSync(join(app, 'node_modules', '@remotion', 'compositor-win32-x64-msvc', 'ffmpeg.exe'))) throw new Error('FFmpeg (Remotion compositor) missing');
  cpSync(join(app, 'node_modules', '@remotion', 'compositor-win32-x64-msvc', 'LICENSE.md'), join(STAGE, 'licenses', 'remotion-compositor-ffmpeg-LICENSE.md'));
}

async function stageBrowser(): Promise<void> {
  step('rendering browser (Chrome Headless Shell, pinned by Remotion)');
  // Let Remotion download its pinned browser into a scratch working directory, then copy it.
  const work = join(CACHE, 'remotion-browser');
  mkdirSync(work, { recursive: true });
  const script = `process.chdir(${JSON.stringify(work)}); const r = await import('@remotion/renderer'); const s = await r.ensureBrowser({ logLevel: 'error' }); console.log(JSON.stringify(s));`;
  const res = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: ROOT, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`ensureBrowser failed: ${res.stderr}`);
  const status = JSON.parse(res.stdout.trim().split('\n').pop()!) as { path: string };
  const dir = dirname(status.path);
  cpSync(dir, join(STAGE, 'browser'), { recursive: true });
  const license = readdirSync(dir).find((f) => /^LICENSE/i.test(f));
  if (license) cpSync(join(dir, license), join(STAGE, 'licenses', 'chrome-headless-shell-LICENSE.txt'));
  const v = spawnSync(join(STAGE, 'browser', 'chrome-headless-shell.exe'), ['--version'], { encoding: 'utf8' });
  console.log(`  ${(v.stdout || status.path).trim()}`);
}

function writeNotices(): void {
  const text = `Claude Reels ${pkg.version} — third-party components

This installer contains:
- Node.js ${NODE_VERSION} (MIT licence) — runtime for the extension server. See node-LICENSE.txt.
- Chrome Headless Shell (Chromium, BSD-style licence and bundled notices) — renders the video frames. See chrome-headless-shell-LICENSE.txt.
- FFmpeg/FFprobe build distributed by Remotion in @remotion/compositor-win32-x64-msvc (LGPL/GPL components) — media processing. See remotion-compositor-ffmpeg-LICENSE.md.
- Remotion (Remotion licence: free for individuals and companies of up to 3 people; larger companies need a company licence, https://www.remotion.dev/license).
- Playwright (Apache-2.0), React (MIT), Zod (MIT), Model Context Protocol SDKs (MIT).
- Background music: generated procedurally by Claude Reels (no third-party recordings).
`;
  writeFileSync(join(STAGE, 'licenses', 'THIRD-PARTY-NOTICES.txt'), text);
  cpSync(join(ROOT, '..', 'LICENSE'), join(STAGE, 'licenses', 'claude-reels-LICENSE.txt'));
}

/** Windows .ico with PNG images (supported since Windows Vista). */
function writeIcon(): void {
  const png = readFileSync(join(ROOT, 'icon.png'));
  const { width } = decodePng(png);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry.writeUInt8(width >= 256 ? 0 : width, 0);
  entry.writeUInt8(width >= 256 ? 0 : width, 1);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(22, 12);
  writeFileSync(join(STAGE, 'icon.ico'), Buffer.concat([header, entry, png]));
}

function findIscc(): string {
  const candidates = [process.env.ISCC, join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Inno Setup 6', 'ISCC.exe'), 'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe', 'C:\\Program Files\\Inno Setup 6\\ISCC.exe'].filter(Boolean) as string[];
  const found = candidates.find((c) => existsSync(c));
  if (!found) throw new Error('Inno Setup 6 (ISCC.exe) not found; install it or set ISCC');
  return found;
}

async function main(): Promise<void> {
  if (!existsSync(join(ROOT, 'dist', 'server', 'index.js')) || !existsSync(join(ROOT, 'dist', 'installer', 'configure.mjs'))) throw new Error('Run "node build/build.ts" first');
  // Fails immediately (before any download) when a release build is not configured for trusted signing.
  const signing = signingConfig();
  if (process.argv.includes('--reuse-stage') && existsSync(join(STAGE, 'browser', 'chrome-headless-shell.exe'))) {
    // Only refresh the application files (fast rebuilds while developing).
    rmSync(join(STAGE, 'app', 'dist'), { recursive: true, force: true });
    cpSync(join(ROOT, 'dist'), join(STAGE, 'app', 'dist'), { recursive: true });
  } else {
    rmSync(STAGE, { recursive: true, force: true });
    mkdirSync(join(STAGE, 'licenses'), { recursive: true });
    stageApp();
    await stageNode();
    await stageBrowser();
    writeNotices();
  }
  writeIcon();
  const signCache = join(ROOT, '.cache', 'signing');
  const isccArgs = [`/DAppVersion=${pkg.version}`, `/DStageDir=${STAGE}`, `/O${OUT}`, '/Qp'];
  const wrapper = join(STAGE, 'sign.cmd');
  let skipped: Array<{ file: string; reason: string }> = [];
  if (signing.mode !== 'none') {
    step(`code signing (${signing.mode}): bundled executables`);
    skipped = (await signUnsignedIn(STAGE, signing, signCache)).skipped;
    // Inno Setup signs Setup and the uninstaller through this wrapper (its path has no spaces).
    writeFileSync(wrapper, `@"${process.execPath}" "${join(ROOT, 'build', 'sign-file.ts')}" %*\r\n`);
    isccArgs.push('/DSignTool=1', `/Sreels=${wrapper} $f`);
  } else {
    rmSync(wrapper, { force: true });
    console.log('\n⚠ Code signing is not configured (REELS_SIGNING_MODE): building an UNSIGNED installer for testing only.');
  }
  step('Inno Setup');
  mkdirSync(OUT, { recursive: true });
  rmSync(join(OUT, 'signing-report.json'), { force: true });
  sh(findIscc(), [...isccArgs, join(ROOT, 'installer', 'claude-reels.iss')], ROOT);
  const exe = join(OUT, 'Claude-Reels-Setup-x64.exe');
  if (signing.mode !== 'none') {
    step('verifying signatures');
    const skippedSet = new Set(skipped.map((x) => x.file));
    const v = verifyFiles([exe, ...peFiles(STAGE).filter((f) => !skippedSet.has(f))], signing);
    const report = {
      mode: signing.mode,
      requireTrusted: signing.requireTrusted,
      ok: v.ok,
      problems: v.problems,
      notSignable: skipped.map((x) => ({ ...x, file: x.file.replace(STAGE, '<stage>') })),
      files: v.files.map((f) => ({ ...f, file: f.file.replace(STAGE, '<stage>').replace(OUT, '<releases>') })),
    };
    writeFileSync(join(OUT, 'signing-report.json'), JSON.stringify(report, null, 2));
    if (!v.ok) throw new Error(`Signature verification failed:\n${v.problems.join('\n')}`);
    console.log(`  ${v.files.length} files verified (${signing.requireTrusted ? 'trusted chain required' : 'test mode'})`);
  }
  // Checksums are calculated after signing (signing changes the files).
  const sums = readdirSync(OUT)
    .filter((f) => /\.(exe|mcpb)$/.test(f))
    .map((f) => `${sha256(join(OUT, f))}  ${f}`)
    .join('\n');
  writeFileSync(join(OUT, 'SHA256SUMS.txt'), sums + '\n');
  console.log(`\n✓ ${exe} (${(statSync(exe).size / 1024 / 1024).toFixed(1)} MB)`);
}

await main();
