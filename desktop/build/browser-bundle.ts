// The rendering browser (Chrome Headless Shell) pinned by the installed Remotion version, shared by
// the Windows installer and the .mcpb package so the first render never downloads anything.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** Folder that contains chrome-headless-shell(.exe) for the host platform, downloaded once into the cache. */
export function pinnedBrowserDir(root: string, cacheDir: string): string {
  const work = join(cacheDir, 'remotion-browser');
  mkdirSync(work, { recursive: true });
  const script = `process.chdir(${JSON.stringify(work)}); const r = await import('@remotion/renderer'); const s = await r.ensureBrowser({ logLevel: 'error' }); console.log(JSON.stringify(s));`;
  const res = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: root, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`ensureBrowser failed: ${res.stderr}`);
  const status = JSON.parse(res.stdout.trim().split('\n').pop()!) as { path: string };
  return dirname(status.path);
}

/** Copies the pinned browser to dest; returns its version line and the licence file name, if any. */
export function copyPinnedBrowser(root: string, cacheDir: string, dest: string): { version: string; license: string | null; source: string } {
  const dir = pinnedBrowserDir(root, cacheDir);
  cpSync(dir, dest, { recursive: true });
  const license = readdirSync(dir).find((f) => /^LICENSE/i.test(f)) ?? null;
  const exe = join(dest, process.platform === 'win32' ? 'chrome-headless-shell.exe' : 'chrome-headless-shell');
  const v = spawnSync(exe, ['--version'], { encoding: 'utf8' });
  return { version: (v.stdout || exe).trim(), license, source: dir };
}
