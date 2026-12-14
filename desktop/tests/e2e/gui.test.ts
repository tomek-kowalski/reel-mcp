import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import type { Browser, Page } from 'playwright-core';
import { closeSharedBrowser, sharedBrowser } from '../../src/deps/browser.ts';
import { FAILURE_TEXTS } from '../../src/jobs/state.ts';
import { cleanup, connect, ROOT, tempDir, type Connected } from '../helpers.ts';

/**
 * The complete graphical workflow, as a Claude Desktop user experiences it. The real chat view
 * (dist/ui/studio.html) runs in a browser inside a host page that uses the official MCP Apps host
 * bridge (AppBridge); its tool calls go to the real extension server over stdio.
 *
 * User actions: (1) pick photos in the system dialog (answered by the test), (2) wait,
 * (3) click "Zapisz film". That is one confirmation click after asset selection.
 */
let work: string;
let conn: Connected;
let browser: Browser;
const messages: string[] = [];
const contexts: string[] = [];
const shots = join(ROOT, 'test-results');

const HOST_HTML = `<!doctype html><html><body style="margin:0;background:#f5f4f0">
<iframe id="view" sandbox="allow-scripts" style="width:760px;height:620px;border:0"></iframe>
<script>window.__HOST__</script></body></html>`;

async function hostScript(): Promise<string> {
  const r = await build({
    stdin: {
      contents: `
import { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge';
window.startView = async (html) => {
  const iframe = document.getElementById('view');
  const bridge = new AppBridge(null, { name: 'test-host', version: '1.0.0' }, { serverTools: {}, updateModelContext: { text: {} }, message: { text: {} }, openLinks: {} });
  bridge.oncalltool = async (params) => window.hostCallTool(params);
  bridge.onmessage = async (params) => { await window.hostMessage(JSON.stringify(params)); return {}; };
  bridge.onupdatemodelcontext = async (params) => { await window.hostContext(JSON.stringify(params)); return {}; };
  const ready = new Promise((r) => (bridge.oninitialized = r));
  await bridge.connect(new PostMessageTransport(iframe.contentWindow, iframe.contentWindow));
  const loaded = new Promise((r) => (iframe.onload = r));
  iframe.srcdoc = html;
  await loaded;
  await ready;
  window.bridge = bridge;
};
window.deliver = async (input, result) => {
  await window.bridge.sendToolInput({ arguments: input });
  await window.bridge.sendToolResult(result);
};`,
      resolveDir: ROOT,
      loader: 'ts',
    },
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    logLevel: 'error',
  });
  return r.outputFiles[0]!.text;
}

async function openView(page: Page, html: string): Promise<void> {
  await page.setContent(HOST_HTML.replace('window.__HOST__', () => ''), { waitUntil: 'load' });
  await page.addScriptTag({ content: await hostScript() });
  await page.evaluate((h) => (window as unknown as { startView: (h: string) => Promise<void> }).startView(h), html);
}

const frame = (page: Page) => page.frameLocator('#view');

beforeAll(async () => {
  work = tempDir('claude-reels-gui-');
  mkdirSync(shots, { recursive: true });
  const photos = join(ROOT, 'examples', 'demo-photos');
  conn = await connect({
    CLAUDE_REELS_DATA: join(work, 'data'),
    CLAUDE_REELS_OUTPUT: join(work, 'videos'),
    CLAUDE_REELS_TEST_PICK: JSON.stringify(readdirSync(photos).map((f) => join(photos, f))),
    CLAUDE_REELS_TEST_SAVE_DIR: join(work, 'saved'),
    CLAUDE_REELS_TEST_NO_OPEN: '1',
  });
  mkdirSync(join(work, 'saved'), { recursive: true });
  browser = await sharedBrowser();
});

afterAll(async () => {
  await conn?.close();
  await closeSharedBrowser();
  if (work) cleanup(work);
});

/**
 * Requests made by the chat window get only the text content back: a host is not required to pass
 * structured content on to the window, and the view must keep working (this is what left the
 * progress bar at 12 % in real use).
 */
function textOnly(r: Record<string, unknown>): Record<string, unknown> {
  const { structuredContent: _dropped, ...rest } = r;
  return rest;
}

describe('graphical workflow in the chat view', () => {
  let html = '';
  let photoIds: string[] = [];

  it('serves the interactive view as an MCP App resource', async () => {
    const tools = (await conn.client.listTools()).tools;
    const create = tools.find((t) => t.name === 'create_reel')!;
    const viewUri = (create._meta as { ui?: { resourceUri?: string } }).ui?.resourceUri ?? '';
    // Versioned, so Claude Desktop never reuses a cached window of an earlier version.
    expect(viewUri).toMatch(/^ui:\/\/claude-reels\/studio-\d+\.\d+\.\d+\.html$/);
    expect(tools.find((t) => t.name === 'ui_status')!._meta).toMatchObject({ ui: { visibility: ['app'] } });
    const res = await conn.client.readResource({ uri: viewUri });
    const c = res.contents[0] as { mimeType: string; text: string };
    expect(c.mimeType).toBe('text/html;profile=mcp-app');
    html = c.text;
    expect(html).toContain('ui_preview_chunk');
  });

  it('shows the photos the user picked in the system dialog', async () => {
    const input = { purpose: 'photos', language: 'pl' };
    const result = await conn.client.callTool({ name: 'add_media', arguments: input }, { timeout: 600_000 });
    const sc = (result as { structuredContent: { assets: Array<{ id: string }> } }).structuredContent;
    photoIds = sc.assets.map((a) => a.id);
    expect(photoIds.length).toBe(5);
    const page = await browser.newPage({ viewport: { width: 800, height: 660 } });
    await page.exposeFunction('hostCallTool', async (p: { name: string; arguments: Record<string, unknown> }) => textOnly(await conn.client.callTool(p, { timeout: 600_000 })));
    await page.exposeFunction('hostMessage', async (m: string) => void messages.push(m));
    await page.exposeFunction('hostContext', async (m: string) => void contexts.push(m));
    await openView(page, html);
    await page.evaluate(([i, r]) => (window as unknown as { deliver: (a: unknown, b: unknown) => Promise<void> }).deliver(i, r), [input, result] as const);
    await expect.poll(async () => frame(page).locator('#media-grid img').count(), { timeout: 20_000 }).toBe(5);
    await expect.poll(async () => frame(page).locator('#media-more').textContent()).toBe('Dodaj zdjęcia lub filmy');
    await page.screenshot({ path: join(shots, 'gui-1-photos.png') });
    await page.close();
  });

  it('creates the reel with progress, shows the video, saves it with one click, copies and requests a change', async () => {
    const input = {
      instruction: 'Przygotuj rolkę na Facebooka i Instagrama promującą nasze nowe meble. Wykorzystaj załączone zdjęcia.',
      title: 'Nowe szafki',
      subject: 'Szafki na wymiar',
      headline: 'Nowe szafki w czterech wykończeniach',
      keyPoints: ['Dąb, orzech, biel i szałwia', 'Szerokość od 40 do 160 cm', 'Dodatkowe półki'],
      callToAction: 'Zapytaj o swoją szafkę',
      photos: photoIds,
      facebookDescription: 'Nowe szafki w czterech wykończeniach: dąb, orzech, biel i szałwia.',
      instagramDescription: 'Nowe szafki 🪵 Dąb, orzech, biel i szałwia.',
      hashtags: ['meble', 'szafki'],
    };
    const page = await browser.newPage({ viewport: { width: 800, height: 660 } });
    page.on('dialog', (d) => void d.dismiss());
    await page.exposeFunction('hostCallTool', async (p: { name: string; arguments: Record<string, unknown> }) => textOnly(await conn.client.callTool(p, { timeout: 600_000 })));
    await page.exposeFunction('hostMessage', async (m: string) => void messages.push(m));
    await page.exposeFunction('hostContext', async (m: string) => void contexts.push(m));
    // Like Claude Desktop: the tool runs; its (possibly still in-progress) result goes to the view.
    const result = await conn.client.callTool({ name: 'create_reel', arguments: input }, { timeout: 900_000 });
    await openView(page, html);
    await page.evaluate(([i, r]) => (window as unknown as { deliver: (a: unknown, b: unknown) => Promise<void> }).deliver(i, r), [input, result] as const);
    const view = frame(page);
    await expect.poll(async () => view.locator('#title').textContent()).toBe('Nowe szafki');
    await page.screenshot({ path: join(shots, 'gui-2-progress.png') });
    // While the reel is made, the view shows only progress (no time limit) and never a failure text.
    const statuses = new Set<string>();
    const widths = new Set<string>();
    expect((result as { isError?: boolean }).isError).toBeFalsy();
    await expect
      .poll(
        async () => {
          statuses.add((await view.locator('#status').textContent()) ?? '');
          widths.add(await view.locator('#bar-fill').evaluate((e) => (e as HTMLElement).style.width));
          return view.locator('#phone video').count();
        },
        { timeout: 900_000, interval: 1000 },
      )
      .toBe(1);
    expect([...statuses].filter((st) => FAILURE_TEXTS.some((f) => st.includes(f)))).toEqual([]);
    // The bar moved beyond the starting value while rendering (updates reached the window).
    expect([...widths].map((w) => parseInt(w, 10)).some((w) => w > 12 && w < 100)).toBe(true);
    expect(statuses.has('Trwa tworzenie rolki.')).toBe(true);
    // The finished video plays inside the chat.
    await expect.poll(async () => view.locator('#phone video').evaluate((v) => (v as HTMLVideoElement).readyState), { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
    const dims = await view.locator('#phone video').evaluate((v) => [(v as HTMLVideoElement).videoWidth, (v as HTMLVideoElement).videoHeight]);
    expect(dims).toEqual([540, 960]);
    await expect.poll(async () => view.locator('#fb').textContent()).toContain('czterech wykończeniach');
    expect(await view.locator('#save').textContent()).toBe('Zapisz film');
    await page.screenshot({ path: join(shots, 'gui-3-ready.png') });
    expect(contexts.some((c) => c.includes('is shown to the user'))).toBe(true);

    // Click 1: save.
    await view.locator('#save').click();
    await expect.poll(async () => view.locator('#toast').textContent(), { timeout: 30_000 }).toContain('Zapisano film');
    const saved = readdirSync(join(work, 'saved'));
    expect(saved.some((f) => f.endsWith('.mp4'))).toBe(true);
    expect(saved.some((f) => f.startsWith('opis-instagram'))).toBe(true);

    // Copy the Instagram description.
    await view.locator('[data-copy="instagram"]').click();
    await expect.poll(async () => view.locator('#toast').textContent(), { timeout: 10_000 }).toContain('Skopiowano');

    // Ask for a change in plain words; it goes to the chat as the user's message.
    await view.locator('#change-input').fill('Zrób krótszą rolkę');
    await view.locator('#change-send').click();
    await expect.poll(() => messages.join('\n')).toContain('Zrób krótszą rolkę');
    await page.close();
  });

  it('keeps the videos where the user finds them (Videos/Claude Reels)', () => {
    const folder = join(work, 'videos', 'nowe-szafki');
    expect(existsSync(folder)).toBe(true);
    const files = readdirSync(folder);
    expect(files).toEqual(expect.arrayContaining(['nowe-szafki.mp4', 'nowe-szafki-okladka.png', 'opis-facebook.txt', 'opis-instagram.txt']));
    writeFileSync(join(shots, 'gui-files.txt'), files.join('\n'));
  });
});
