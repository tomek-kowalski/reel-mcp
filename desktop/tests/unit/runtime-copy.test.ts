import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, tempDir } from '../helpers.ts';

const work = tempDir('claude-reels-runtime-');
process.env.CLAUDE_REELS_DATA = join(work, 'data');
const { localCopyOf, localExecutable } = await import('../../src/deps/runtime-copy.ts');

function fakeBrowser(dir: string, content: string): string {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'chrome-headless-shell.exe'), content);
  writeFileSync(join(dir, 'icudtl.dat'), 'data');
  return join(dir, 'chrome-headless-shell.exe');
}

afterAll(() => cleanup(work));

describe('executables run from a copy outside the extension folder', () => {
  it('is off unless the extension asks for it', () => {
    const exe = fakeBrowser(join(work, 'ext0', 'browser'), 'v0');
    expect(localExecutable('browser', exe)).toBe(exe);
  });

  it('copies once, reuses the copy and removes copies of earlier versions', () => {
    const env = { ...process.env, CLAUDE_REELS_RUN_FROM_DATA: '1' };
    const v1 = fakeBrowser(join(work, 'ext1', 'browser'), 'version one');
    const dir1 = localCopyOf('browser', join(work, 'ext1', 'browser'), 'chrome-headless-shell.exe', env);
    expect(dir1.startsWith(join(work, 'data', 'runtime'))).toBe(true);
    expect(existsSync(join(dir1, 'chrome-headless-shell.exe'))).toBe(true);
    expect(existsSync(join(dir1, 'icudtl.dat'))).toBe(true);
    expect(localCopyOf('browser', join(work, 'ext1', 'browser'), 'chrome-headless-shell.exe', env)).toBe(dir1);
    expect(v1).not.toBe(join(dir1, 'chrome-headless-shell.exe'));

    // An update ships a different browser: a new copy, the old one is removed.
    fakeBrowser(join(work, 'ext2', 'browser'), 'version two, larger');
    const dir2 = localCopyOf('browser', join(work, 'ext2', 'browser'), 'chrome-headless-shell.exe', env);
    expect(dir2).not.toBe(dir1);
    expect(existsSync(dir1)).toBe(false);
    expect(readdirSync(join(work, 'data', 'runtime')).filter((n) => n.startsWith('browser-'))).toHaveLength(1);
  });

  it('falls back to the original folder when copying is impossible', () => {
    const env = { ...process.env, CLAUDE_REELS_RUN_FROM_DATA: '1' };
    const missing = join(work, 'nope', 'browser');
    expect(localCopyOf('browser', missing, 'chrome-headless-shell.exe', env)).toBe(missing);
  });
});
