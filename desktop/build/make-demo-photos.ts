// Renders product "photos" of the fixture cabinet configurator (our own WebGL app) for the demo
// reel and tests: node build/make-demo-photos.ts
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { closeSharedBrowser, sharedBrowser } from '../src/deps/browser.ts';
import { ROOT } from '../tests/helpers.ts';

const out = join(ROOT, 'examples', 'demo-photos');
mkdirSync(out, { recursive: true });
const { startServer } = (await import(pathToFileURL(join(ROOT, 'tests', 'fixtures', 'cabinet-app', 'server.mjs')).href)) as { startServer: (p: number) => Promise<Server> };
const server = await startServer(0);
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
const browser = await sharedBrowser();
const shots: Array<{ name: string; material: string; width?: number; door?: boolean; shelf?: boolean; yaw: number; w: number; h: number }> = [
  { name: 'szafka-dab.jpg', material: 'oak', yaw: -0.55, w: 1200, h: 1500 },
  { name: 'szafka-orzech-otwarta.jpg', material: 'walnut', door: true, shelf: true, yaw: -0.35, w: 1500, h: 1200 },
  { name: 'szafka-biala-szeroka.jpg', material: 'white', width: 150, yaw: -0.8, w: 1600, h: 1200 },
  { name: 'szafka-szalwia.jpg', material: 'sage', shelf: true, door: true, yaw: 0.5, w: 1200, h: 1200 },
  { name: 'szafka-orzech-bok.jpg', material: 'walnut', yaw: -1.2, w: 1080, h: 1500 },
];
for (const s of shots) {
  const page = await browser.newPage({ viewport: { width: s.w / 2, height: s.h / 2 + 330 }, deviceScaleFactor: 2 });
  await page.goto(url);
  await page.waitForFunction(() => (window as unknown as { __APP_READY__?: boolean }).__APP_READY__ === true);
  await page.click(`[data-material=${s.material}]`);
  if (s.width) await page.evaluate((w) => { const el = document.getElementById('width') as HTMLInputElement; el.value = String(w); el.dispatchEvent(new Event('input')); }, s.width);
  if (s.door) await page.click('#door');
  if (s.shelf) await page.click('#module');
  // Rotate by dragging the canvas (the app's own orbit control).
  const box = (await page.locator('#view').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + (s.yaw + 0.55) / 0.007, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(1500); // let the eased animation settle
  await page.locator('#stage').screenshot({ path: join(out, s.name), type: 'jpeg', quality: 90 });
  await page.close();
  console.log(s.name);
}
await closeSharedBrowser();
server.close();
