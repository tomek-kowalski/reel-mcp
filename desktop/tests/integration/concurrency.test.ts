import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, connect, ROOT, tempDir, text, type Connected } from '../helpers.ts';
import { closeSharedBrowser } from '../../src/deps/browser.ts';
import { FAILURE_TEXTS } from '../../src/jobs/state.ts';

/**
 * Claude Desktop can start several Claude Reels server processes that share the data folder (seen
 * in real use: three processes started within 0.6 s). The chat window or Claude may then ask a
 * process that did not start the render for its status. That process must report the real state
 * — never "could not be created" for a reel that is still being made and is later delivered.
 */
let work: string;
let a: Connected;
let b: Connected;

type View = { state: string; statusText: string; ready: boolean; errors: unknown[]; warnings: Array<{ code: string }>; outputPath: string | null };

beforeAll(async () => {
  work = tempDir('claude-reels-concurrency-');
  const env = { CLAUDE_REELS_DATA: join(work, 'data'), CLAUDE_REELS_OUTPUT: join(work, 'videos'), CLAUDE_REELS_TEST_NO_OPEN: '1' };
  [a, b] = await Promise.all([connect(env), connect(env)]);
}, 120_000);

afterAll(async () => {
  await a?.close();
  await b?.close();
  await closeSharedBrowser();
  if (work) cleanup(work);
});

describe('two server processes sharing the data folder', () => {
  it('the other process reports progress and the delivered reel, never a failure', async () => {
    const photos = join(ROOT, 'examples', 'demo-photos');
    const media = await a.client.callTool({ name: 'add_media', arguments: { paths: readdirSync(photos).slice(0, 3).map((f) => join(photos, f)) } }, { timeout: 600_000 });
    const ids = [...text(media as never).matchAll(/(a[0-9a-f]{10}):/g)].map((m) => m[1]!);
    // One photo id that does not exist: a warning, the reel is still made.
    const started = a.client.callTool(
      {
        name: 'create_reel',
        arguments: {
          instruction: 'Przygotuj rolkę o naszych szafkach.',
          title: 'Dwa procesy',
          subject: 'Szafki',
          headline: 'Szafki na wymiar',
          callToAction: 'Zapytaj o ofertę',
          photos: [...ids, 'a0000000000'],
          targetSeconds: 8,
          facebookDescription: 'Szafki.',
          instagramDescription: 'Szafki.',
          language: 'pl',
        },
      },
      { timeout: 900_000 },
    );
    // The reel id appears on disk as soon as the job is created.
    let reelId = '';
    for (let i = 0; i < 200 && !reelId; i++) {
      await new Promise((r) => setTimeout(r, 100));
      reelId = (readdirSync(join(work, 'data', 'reels')).find((f) => f.endsWith('.json')) ?? '').replace('.json', '');
    }
    expect(reelId).toMatch(/^r[0-9a-f]{8}$/);

    // Poll the OTHER process (as the chat window or Claude may) until the reel is finished.
    const seenB: View[] = [];
    let last: View | null = null;
    for (let i = 0; i < 600; i++) {
      const view = (await b.client.callTool({ name: 'ui_status', arguments: { reelId } })) as { structuredContent: View; isError?: boolean };
      expect(view.isError).toBeFalsy();
      last = view.structuredContent;
      seenB.push(last);
      const status = (await b.client.callTool({ name: 'reel_status', arguments: { reelId } })) as { content: Array<{ text?: string }>; isError?: boolean };
      expect(status.isError, status.content[0]?.text).toBeFalsy();
      expect(status.content[0]?.text).not.toMatch(/could not be created/);
      if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(last.state)) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const first = (await started) as { structuredContent: View; isError?: boolean };
    expect(first.isError).toBeFalsy();

    expect(last!.state).toBe('COMPLETED');
    expect(last!.ready).toBe(true);
    expect(last!.statusText).toBe('Rolka została utworzona. Niektóre materiały zostały pominięte lub automatycznie dostosowane.');
    expect(last!.warnings.map((w) => w.code)).toContain('media-skipped');
    expect(last!.outputPath).toMatch(/dwa-procesy\.mp4$/);
    expect(seenB.some((v) => v.state === 'RENDERING' || v.state === 'PREPARING' || v.state === 'VERIFYING')).toBe(true);
    expect(seenB.filter((v) => FAILURE_TEXTS.some((f) => v.statusText.includes(f)))).toEqual([]);
    const final = text((await b.client.callTool({ name: 'reel_status', arguments: { reelId } })) as never);
    expect(final).toMatch(/is ready/);
    expect(final).toContain('Quality check: passed');
  });
});
