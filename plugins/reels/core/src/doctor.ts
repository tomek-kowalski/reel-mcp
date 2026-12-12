import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { enginePath } from './paths.ts';
import { findBinary } from './ffmpeg.ts';

export interface DependencyStatus {
  id: string;
  label: string;
  ok: boolean;
  version: string | null;
  detail: string;
  fix?: string;
  required: boolean;
}

export const MIN_NODE = [22, 18, 0] as const;

export function parseVersion(v: string): number[] {
  return v.replace(/^v/, '').split(/[.-]/).slice(0, 3).map((x) => Number.parseInt(x, 10) || 0);
}

export function versionAtLeast(v: string, min: readonly number[]): boolean {
  const p = parseVersion(v);
  for (let i = 0; i < min.length; i++) {
    if ((p[i] ?? 0) > min[i]!) return true;
    if ((p[i] ?? 0) < min[i]!) return false;
  }
  return true;
}

function cmdVersion(cmd: string, args: string[]): string | null {
  // npm is a .cmd shim on Windows and needs a shell; the arguments here are constants.
  const r = process.platform === 'win32'
    ? spawnSync([cmd, ...args].join(' '), { encoding: 'utf8', shell: true, windowsHide: true, timeout: 20_000 })
    : spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 20_000 });
  if (r.status !== 0) return null;
  return (r.stdout || r.stderr).trim().split('\n')[0] ?? null;
}

function resolvePackage(name: string): string | null {
  try {
    const req = createRequire(enginePath('package.json'));
    const pkg = req(`${name}/package.json`) as { version: string };
    return pkg.version;
  } catch {
    return null;
  }
}

/** Checks Node, npm, engine packages, FFmpeg/FFprobe and browsers. Never installs anything. */
export async function checkDependencies(): Promise<DependencyStatus[]> {
  const out: DependencyStatus[] = [];
  const nodeOk = versionAtLeast(process.version, MIN_NODE);
  out.push({ id: 'node', label: 'Node.js', ok: nodeOk, version: process.version, detail: nodeOk ? 'supported' : `Node ${MIN_NODE.join('.')} or newer is required (TypeScript type stripping)`, fix: nodeOk ? undefined : 'Install Node.js 22.18+ (LTS 24 recommended) from https://nodejs.org', required: true });
  const npm = cmdVersion('npm', ['--version']);
  out.push({ id: 'npm', label: 'npm', ok: npm !== null, version: npm, detail: npm ? 'found' : 'npm not found on PATH', fix: npm ? undefined : 'npm ships with Node.js; reinstall Node.js', required: true });

  const engineInstalled = existsSync(enginePath('node_modules', 'remotion'));
  for (const pkg of ['remotion', '@remotion/renderer', '@remotion/bundler', 'playwright', 'zod', 'react']) {
    const v = resolvePackage(pkg);
    out.push({ id: `pkg:${pkg}`, label: pkg, ok: v !== null, version: v, detail: v ? 'installed' : 'not installed', fix: v ? undefined : 'Run "reels setup"', required: true });
  }
  const remotionVersions = ['remotion', '@remotion/renderer', '@remotion/bundler', '@remotion/cli', '@remotion/transitions'].map(resolvePackage).filter(Boolean);
  if (new Set(remotionVersions).size > 1) {
    out.push({ id: 'remotion-versions', label: 'Remotion package versions', ok: false, version: remotionVersions.join(', '), detail: 'All @remotion/* packages must have the same version', fix: 'Run "reels setup --force"', required: true });
  }

  for (const name of ['ffmpeg', 'ffprobe'] as const) {
    const b = findBinary(name);
    out.push({ id: name, label: name === 'ffmpeg' ? 'FFmpeg' : 'FFprobe', ok: b !== null, version: b?.version ?? null, detail: b ? `${b.source}: ${b.path}` : 'not found', fix: b ? undefined : 'Run "reels setup" (Remotion ships FFmpeg) or install FFmpeg on PATH', required: true });
  }

  // Remotion's headless Chrome
  let remotionBrowser: DependencyStatus = { id: 'browser:remotion', label: 'Chrome Headless Shell (rendering)', ok: false, version: null, detail: 'not checked', fix: 'Run "reels setup"', required: true };
  if (engineInstalled) {
    try {
      const renderer = await import('@remotion/renderer');
      const status = await (renderer as unknown as { getBrowserStatus?: () => Promise<{ type: string; path?: string }> }).getBrowserStatus?.();
      if (status) remotionBrowser = { ...remotionBrowser, ok: status.type !== 'no-browser', detail: status.type, version: null };
      else {
        const dir = enginePath('node_modules', '.remotion');
        remotionBrowser = { ...remotionBrowser, ok: existsSync(dir), detail: existsSync(dir) ? `downloaded in ${dir}` : 'not downloaded yet' };
      }
    } catch (e) {
      remotionBrowser = { ...remotionBrowser, detail: (e as Error).message };
    }
  }
  out.push(remotionBrowser);

  // Playwright Chromium (recording)
  let pw: DependencyStatus = { id: 'browser:playwright', label: 'Playwright Chromium (recording)', ok: false, version: null, detail: 'playwright not installed', fix: 'Run "reels setup --with-browsers" or set "channel": "chrome" in recordings', required: false };
  if (resolvePackage('playwright')) {
    try {
      const { chromium } = await import('playwright');
      const path = chromium.executablePath();
      pw = existsSync(path) ? { ...pw, ok: true, detail: path, fix: undefined } : { ...pw, detail: `not downloaded (${path})` };
    } catch (e) {
      pw = { ...pw, detail: (e as Error).message.split('\n')[0]! };
    }
  }
  out.push(pw);
  return out;
}
