import { existsSync } from 'node:fs';
import type { Browser } from 'playwright-core';
import { log } from './logger.ts';
import { dataDir } from './paths.ts';

/**
 * The rendering browser (Chrome Headless Shell) is downloaded once by Remotion into the
 * application's data folder — never into the read-only extension folder. Remotion picks the
 * download location from the working directory, so the server runs with cwd = dataDir().
 */
let ensured: Promise<string> | null = null;

export function enterDataDir(): void {
  const dir = dataDir();
  if (process.cwd() !== dir) process.chdir(dir);
}

export class SetupError extends Error {
  readonly userKey = 'err_download' as const;
}

/** Ensures the browser exists; returns its executable path. Safe to call concurrently. */
export function ensureRenderingBrowser(onFirstDownload?: () => void): Promise<string> {
  if (ensured) return ensured;
  // The Windows installer ships a pinned browser; use it and never download.
  const bundled = process.env.CLAUDE_REELS_BROWSER;
  if (bundled && existsSync(bundled)) return (ensured = Promise.resolve(bundled));
  ensured = (async () => {
    enterDataDir();
    const { ensureBrowser, getBrowserStatus } = (await import('@remotion/renderer')) as unknown as {
      ensureBrowser: (o?: Record<string, unknown>) => Promise<{ type: string; path?: string }>;
      getBrowserStatus?: () => Promise<{ type: string; path?: string }>;
    };
    try {
      const before = getBrowserStatus ? await getBrowserStatus() : null;
      if (!before || before.type === 'no-browser') onFirstDownload?.();
      const status = await ensureBrowser({ logLevel: 'error' });
      if (!status.path || !existsSync(status.path)) throw new Error(`Browser status ${status.type} without executable`);
      log('info', 'rendering browser ready', status);
      return status.path;
    } catch (e) {
      ensured = null;
      log('error', 'browser download failed', e);
      throw new SetupError((e as Error).message);
    }
  })();
  return ensured;
}

let shared: Promise<Browser> | null = null;

/** Headless browser for image conversion and website capture (same Chrome as rendering). */
export async function sharedBrowser(): Promise<Browser> {
  if (shared) {
    const b = await shared;
    if (b.isConnected()) return b;
  }
  shared = (async () => {
    const executablePath = await ensureRenderingBrowser();
    const { chromium } = await import('playwright-core');
    return chromium.launch({ executablePath, headless: true, args: ['--enable-unsafe-swiftshader', '--hide-scrollbars', '--mute-audio'] });
  })();
  try {
    return await shared;
  } catch (e) {
    shared = null;
    throw e;
  }
}

export async function closeSharedBrowser(): Promise<void> {
  if (!shared) return;
  try {
    await (await shared).close();
  } catch {
    // already closed
  }
  shared = null;
}
