import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright';
import type { TimelineEvent } from '../../schemas/src/render-props.ts';
import type { RecordingAction, RecordingConfig } from '../../schemas/src/recording.ts';
import type { NetworkTracker } from './readiness.ts';
import { waitForReady } from './readiness.ts';
import { describeTarget, isRiskyTarget } from './safety.ts';

export interface ActionContext {
  page: Page;
  config: RecordingConfig;
  tracker: NetworkTracker;
  /** Seconds since the start of the usable recording. */
  now: () => number;
  events: TimelineEvent[];
  screenshotDir: string;
  warnings: string[];
  pointer: { x: number; y: number };
}

/** Extension point: register additional action handlers by name. */
export type ActionHandler = (ctx: ActionContext, action: RecordingAction) => Promise<void>;
const customHandlers = new Map<string, ActionHandler>();
export function registerAction(name: string, handler: ActionHandler): void {
  customHandlers.set(name, handler);
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

async function pointOf(ctx: ActionContext, target: { selector: string } | { x: number; y: number }): Promise<{ x: number; y: number }> {
  if ('x' in target) return { x: target.x, y: target.y };
  const loc = ctx.page.locator(target.selector).first();
  await loc.waitFor({ state: 'visible', timeout: 15_000 });
  await loc.scrollIntoViewIfNeeded();
  const box = await loc.boundingBox();
  if (!box) throw new Error(`Element "${target.selector}" has no visible box`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Human-like eased pointer movement; logs positions to the timeline. */
export async function smoothMove(ctx: ActionContext, to: { x: number; y: number }, durationMs: number, type: TimelineEvent['type'] = 'move'): Promise<void> {
  const from = { ...ctx.pointer };
  // Slight arc so the motion does not look robotic.
  const bend = Math.min(80, Math.hypot(to.x - from.x, to.y - from.y) * 0.12);
  // Wall-clock driven: the motion lasts durationMs however slow each step is (WebGL pages
  // redraw on every pointer event, so per-step latency varies a lot).
  const start = Date.now();
  let lastLogged = -1;
  for (;;) {
    const k = durationMs <= 0 ? 1 : Math.min(1, (Date.now() - start) / durationMs);
    const t = easeInOut(k);
    const arc = Math.sin(Math.PI * k) * bend;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t - arc;
    await ctx.page.mouse.move(x, y);
    ctx.pointer = { x, y };
    const now = ctx.now();
    if (now - lastLogged >= 0.05 || k === 1) {
      ctx.events.push({ t: now, type, x: Math.round(x), y: Math.round(y) });
      lastLogged = now;
    }
    if (k >= 1) break;
    await ctx.page.waitForTimeout(12);
  }
}

async function guardClick(ctx: ActionContext, action: Extract<RecordingAction, { action: 'click' }>): Promise<void> {
  if (!ctx.config.safety.guardRiskyClicks || action.allowRisky || !('selector' in action.target)) return;
  const risk = isRiskyTarget(await describeTarget(ctx.page, action.target.selector));
  if (risk) {
    throw new Error(`Refusing to click "${action.target.selector}": ${risk}. Recordings never place orders, pay, publish, send or delete. Set "allowRisky": true only for harmless UI (and keep mutating requests blocked).`);
  }
}

export async function runAction(ctx: ActionContext, action: RecordingAction): Promise<void> {
  const { page } = ctx;
  const mark = (type: TimelineEvent['type'], extra: Partial<TimelineEvent> = {}) => ctx.events.push({ t: ctx.now(), type, label: action.label, ...extra });
  switch (action.action) {
    case 'goto':
      await page.goto(new URL(action.url, page.url() || ctx.config.url).toString(), { waitUntil: 'domcontentloaded' });
      await waitForReady(page, ctx.tracker, ctx.config.readiness);
      mark('marker', { label: action.label ?? `goto ${action.url}` });
      break;
    case 'wait':
      await page.waitForTimeout(action.ms);
      break;
    case 'waitForSelector':
      await page.waitForSelector(action.selector, { state: action.state, timeout: 30_000 });
      break;
    case 'waitForExpression':
      await page.waitForFunction(action.expression, undefined, { timeout: 30_000, polling: 100 });
      break;
    case 'waitForReady': {
      const r = await waitForReady(page, ctx.tracker, ctx.config.readiness);
      ctx.warnings.push(...r.warnings);
      break;
    }
    case 'move':
      await smoothMove(ctx, await pointOf(ctx, action.target), action.durationMs);
      break;
    case 'hover':
      await smoothMove(ctx, await pointOf(ctx, action.target), 600);
      break;
    case 'click': {
      await guardClick(ctx, action);
      const p = await pointOf(ctx, action.target);
      await smoothMove(ctx, p, 650);
      await page.mouse.down({ button: action.button });
      mark('click', { x: Math.round(p.x), y: Math.round(p.y) });
      await page.waitForTimeout(70);
      await page.mouse.up({ button: action.button });
      break;
    }
    case 'fill': {
      const p = await pointOf(ctx, { selector: action.selector });
      await smoothMove(ctx, p, 600);
      await page.mouse.click(p.x, p.y);
      mark('click', { x: Math.round(p.x), y: Math.round(p.y) });
      await page.locator(action.selector).first().fill('');
      await page.keyboard.type(action.value, { delay: action.typeDelayMs });
      mark('fill');
      break;
    }
    case 'select': {
      const p = await pointOf(ctx, { selector: action.selector });
      await smoothMove(ctx, p, 600);
      mark('click', { x: Math.round(p.x), y: Math.round(p.y) });
      await page.locator(action.selector).first().selectOption(action.value);
      break;
    }
    case 'check': {
      const p = await pointOf(ctx, { selector: action.selector });
      await smoothMove(ctx, p, 600);
      mark('click', { x: Math.round(p.x), y: Math.round(p.y) });
      await page.locator(action.selector).first().setChecked(action.checked);
      break;
    }
    case 'press':
      await page.keyboard.press(action.key);
      mark('key', { label: action.key });
      break;
    case 'scroll': {
      if (action.to) {
        const box = await page.locator(action.to).first().boundingBox();
        const delta = box ? box.y - (ctx.config.viewport.height * 0.2) : 0;
        await wheelSmooth(ctx, delta, action.durationMs);
      } else await wheelSmooth(ctx, action.by ?? ctx.config.viewport.height * 0.8, action.durationMs);
      break;
    }
    case 'drag': {
      const from = await pointOf(ctx, action.from);
      const to = 'dx' in action.to ? { x: from.x + action.to.dx, y: from.y + action.to.dy } : await pointOf(ctx, action.to);
      await smoothMove(ctx, from, 500);
      await page.mouse.down();
      mark('down', { x: Math.round(from.x), y: Math.round(from.y) });
      await smoothMove(ctx, to, action.durationMs);
      await page.mouse.up();
      mark('up', { x: Math.round(to.x), y: Math.round(to.y) });
      break;
    }
    case 'orbit': {
      const box = await page.locator(action.selector).first().boundingBox();
      if (!box) throw new Error(`Canvas "${action.selector}" not visible`);
      const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const dx = action.degrees * action.pixelsPerDegree;
      const dy = action.vertical * action.pixelsPerDegree;
      await smoothMove(ctx, { x: start.x - dx / 2, y: start.y - dy / 2 }, 500);
      await page.mouse.down();
      mark('down', { x: Math.round(ctx.pointer.x), y: Math.round(ctx.pointer.y) });
      await smoothMove(ctx, { x: start.x + dx / 2, y: start.y + dy / 2 }, action.durationMs);
      await page.mouse.up();
      mark('up', { x: Math.round(ctx.pointer.x), y: Math.round(ctx.pointer.y) });
      break;
    }
    case 'wheel': {
      const box = await page.locator(action.selector).first().boundingBox();
      if (box) await smoothMove(ctx, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, 400);
      for (let i = 0; i < action.steps; i++) {
        await page.mouse.wheel(0, action.deltaY / action.steps);
        await page.waitForTimeout(30);
      }
      mark('scroll');
      break;
    }
    case 'screenshot': {
      mkdirSync(ctx.screenshotDir, { recursive: true });
      await page.screenshot({ path: join(ctx.screenshotDir, `${action.name}.png`), fullPage: action.fullPage });
      mark('marker', { label: `screenshot ${action.name}` });
      break;
    }
    default: {
      const handler = customHandlers.get((action as { action: string }).action);
      if (!handler) throw new Error(`Unknown action ${(action as { action: string }).action}`);
      await handler(ctx, action);
    }
  }
  if (action.pauseAfter > 0) await page.waitForTimeout(action.pauseAfter);
}

async function wheelSmooth(ctx: ActionContext, delta: number, durationMs: number): Promise<void> {
  const start = Date.now();
  let done = 0;
  for (;;) {
    const k = durationMs <= 0 ? 1 : Math.min(1, (Date.now() - start) / durationMs);
    const target = delta * easeInOut(k);
    if (target !== done) await ctx.page.mouse.wheel(0, target - done);
    done = target;
    if (k >= 1) break;
    await ctx.page.waitForTimeout(16);
  }
  ctx.events.push({ t: ctx.now(), type: 'scroll' });
}
