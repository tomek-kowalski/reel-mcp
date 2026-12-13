// Records real footage of the fixture cabinet configurator (our own WebGL app) for the demo reel:
// a horizontal 16:9 clip and a vertical phone-style clip.   node build/make-demo-videos.ts <outDir>
import { mkdirSync, rmSync } from 'node:fs';
import type { Page } from 'playwright-core';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { closeSharedBrowser, sharedBrowser } from '../src/deps/browser.ts';
import { ffmpeg } from '../src/validation/ffmpeg.ts';
import { ROOT } from '../tests/helpers.ts';

const out = process.argv[2] ?? join(ROOT, 'examples', 'demo-videos');
mkdirSync(out, { recursive: true });
const { startServer } = (await import(pathToFileURL(join(ROOT, 'tests', 'fixtures', 'cabinet-app', 'server.mjs')).href)) as { startServer: (p: number) => Promise<Server> };
const server = await startServer(0);
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
const browser = await sharedBrowser();

async function record(name: string, viewport: { width: number; height: number }, material: string, script: (step: number, total: number, page: Page, box: { x: number; y: number; width: number; height: number }) => Promise<void>): Promise<void> {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  await page.goto(url);
  await page.waitForFunction(() => (window as unknown as { __APP_READY__?: boolean }).__APP_READY__ === true);
  await page.click(`[data-material=${material}]`);
  await page.waitForTimeout(800);
  const box = (await page.locator('#view').boundingBox())!;
  const frames = join(out, `_${name}`);
  mkdirSync(frames, { recursive: true });
  const total = 120; // 8 s at 15 fps
  for (let i = 0; i < total; i++) {
    await script(i, total, page, box);
    await page.screenshot({ path: join(frames, `f${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 90 });
  }
  await page.close();
  await ffmpeg(['-y', '-framerate', '15', '-i', join(frames, 'f%04d.jpg'), '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', join(out, `${name}.mp4`)]);
  rmSync(frames, { recursive: true, force: true });
  console.log(`${name}.mp4`);
}

// Horizontal: a slow orbit around the walnut cabinet, then the door opens.
await record('konfigurator-poziomo', { width: 1280, height: 720 }, 'walnut', async (i, total, page, box) => {
  if (i === 0) {
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
    await page.mouse.down();
  }
  if (i < 70) await page.mouse.move(box.x + box.width * (0.3 + (0.4 * i) / 70), box.y + box.height / 2);
  if (i === 70) await page.mouse.up();
  if (i === 80) await page.click('#door');
  if (i === 100) await page.click('#module');
});

// Vertical (phone): oak cabinet, change to sage, add a shelf.
await record('konfigurator-pionowo', { width: 540, height: 960 }, 'oak', async (i, _t, page, box) => {
  if (i === 20) await page.click('[data-material=sage]');
  if (i === 50) await page.click('#door');
  if (i === 75) await page.click('#module');
  if (i > 85 && i < 118) await page.mouse.move(box.x + box.width * (0.35 + (i - 85) / 100), box.y + box.height / 2);
  if (i === 86) await page.mouse.down();
  if (i === 117) await page.mouse.up();
});

await closeSharedBrowser();
server.close();
