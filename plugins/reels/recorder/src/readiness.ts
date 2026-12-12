import { createHash } from 'node:crypto';
import type { Page, Request } from 'playwright';
import type { Readiness } from '../../schemas/src/recording.ts';
import { decodePng, imageStats } from '../../core/src/png.ts';

export interface ReadinessResult {
  ms: number;
  steps: Array<{ step: string; ms: number; ok: boolean; note?: string }>;
  warnings: string[];
}

/** Tracks requests in flight; long-lived ones (streams, long polling) are ignored after 10 s. */
export class NetworkTracker {
  private readonly inflight = new Map<Request, number>();
  private lastActivity = Date.now();
  constructor(page: Page) {
    page.on('request', (r) => {
      if (r.resourceType() === 'websocket' || r.resourceType() === 'eventsource') return;
      this.inflight.set(r, Date.now());
      this.lastActivity = Date.now();
    });
    const done = (r: Request) => {
      this.inflight.delete(r);
      this.lastActivity = Date.now();
    };
    page.on('requestfinished', done);
    page.on('requestfailed', done);
  }
  pending(): number {
    const now = Date.now();
    let n = 0;
    for (const started of this.inflight.values()) if (now - started < 10_000) n++;
    return n;
  }
  async waitForIdle(idleMs: number, deadline: number): Promise<boolean> {
    while (Date.now() < deadline) {
      if (this.pending() === 0 && Date.now() - this.lastActivity >= idleMs) return true;
      await new Promise((r) => setTimeout(r, 50));
    }
    return false;
  }
}

async function step(result: ReadinessResult, name: string, fn: () => Promise<boolean | string>): Promise<void> {
  const t = Date.now();
  try {
    const r = await fn();
    const ok = r === true;
    result.steps.push({ step: name, ms: Date.now() - t, ok, note: typeof r === 'string' ? r : undefined });
    if (!ok) result.warnings.push(`${name}: ${typeof r === 'string' ? r : 'not reached before timeout'}`);
  } catch (e) {
    result.steps.push({ step: name, ms: Date.now() - t, ok: false, note: (e as Error).message });
    result.warnings.push(`${name}: ${(e as Error).message.split('\n')[0]}`);
  }
}

/** Waits until the canvas has drawn something and its pixels stop changing. */
async function waitForStableCanvas(page: Page, selector: string, stableFrames: number, intervalMs: number, deadline: number): Promise<boolean | string> {
  const canvas = page.locator(selector).first();
  await canvas.waitFor({ state: 'visible', timeout: Math.max(1000, deadline - Date.now()) });
  // The app must have created a WebGL context (counted by the init script).
  await page.waitForFunction(() => ((window as unknown as { __reelsWebgl?: number }).__reelsWebgl ?? 0) > 0, undefined, { timeout: Math.max(1000, deadline - Date.now()), polling: 100 });
  let last = '';
  let same = 0;
  let nonBlank = false;
  while (Date.now() < deadline) {
    const png = await canvas.screenshot({ animations: 'allow', timeout: 10_000 });
    const hash = createHash('sha1').update(png).digest('hex');
    if (!nonBlank) nonBlank = imageStats(decodePng(png)).stdLuma > 2;
    same = hash === last ? same + 1 : 0;
    last = hash;
    if (nonBlank && same >= stableFrames - 1) return true;
    await page.waitForTimeout(intervalMs);
  }
  return nonBlank ? 'canvas kept changing (continuous animation); continuing with a rendered canvas' : 'canvas stayed blank';
}

/**
 * Readiness detection: fonts, network idle, images, DOM quiet, optional selector/expression,
 * and WebGL initialization + visual stability. No fixed sleeps.
 */
export async function waitForReady(page: Page, tracker: NetworkTracker, r: Readiness): Promise<ReadinessResult> {
  const t0 = Date.now();
  const deadline = t0 + r.timeoutMs;
  const result: ReadinessResult = { ms: 0, steps: [], warnings: [] };
  const remaining = () => Math.max(500, deadline - Date.now());
  await step(result, 'dom', async () => {
    await page.waitForLoadState('domcontentloaded', { timeout: remaining() });
    return true;
  });
  if (r.selector) {
    await step(result, 'selector', async () => {
      await page.waitForSelector(r.selector!, { state: 'visible', timeout: remaining() });
      return true;
    });
  }
  if (r.network) await step(result, 'network-idle', () => tracker.waitForIdle(r.idleMs, deadline));
  if (r.fonts) await step(result, 'fonts', async () => page.evaluate(async () => (await document.fonts.ready, true)));
  if (r.images) {
    await step(result, 'images', async () => {
      await page.waitForFunction(() => [...document.images].every((i) => i.complete), undefined, { timeout: remaining(), polling: 100 });
      return true;
    });
  }
  if (r.expression) {
    await step(result, 'expression', async () => {
      await page.waitForFunction(r.expression!, undefined, { timeout: remaining(), polling: 100 });
      return true;
    });
  }
  if (r.webgl) {
    const cfg = r.webgl === true ? { selector: 'canvas', stableFrames: 4, sampleIntervalMs: 150 } : r.webgl;
    // Stability gets at most 10 s so continuously animated scenes do not block the recording.
    await step(result, 'webgl', () => waitForStableCanvas(page, cfg.selector, cfg.stableFrames, cfg.sampleIntervalMs, Math.min(deadline, Date.now() + 10_000 + 20_000)));
  }
  if (r.domQuietMs > 0) {
    await step(result, 'dom-quiet', async () => {
      const until = Math.min(deadline, Date.now() + 8000);
      while (Date.now() < until) {
        const last = await page.evaluate(() => (window as unknown as { __reelsLastMutation: number }).__reelsLastMutation);
        if (Date.now() - last >= r.domQuietMs) return true;
        await page.waitForTimeout(50);
      }
      return 'DOM kept changing; continuing';
    });
  }
  // Two animation frames so the last layout is painted.
  await page.evaluate(() => new Promise<void>((res) => requestAnimationFrame(() => requestAnimationFrame(() => res()))));
  result.ms = Date.now() - t0;
  return result;
}
