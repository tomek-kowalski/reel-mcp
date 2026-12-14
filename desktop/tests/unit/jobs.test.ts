import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, tempDir } from '../helpers.ts';
import type { Asset, AssetCorrection } from '../../src/assets/types.ts';
import type { Reel } from '../../src/jobs/manager.ts';
import type { RenderInput, RenderResult } from '../../src/render/reel.ts';

/**
 * Regression tests for job states and messages. The real job manager, planner and final output
 * verification run; only the renderer is replaced, producing real (small) MP4 files with FFmpeg or
 * the failure under test. Every status text seen during a job is recorded, so the tests prove that
 * a definitive failure message never appears in a successful workflow.
 */
const work = tempDir('claude-reels-jobs-');
process.env.CLAUDE_REELS_DATA = join(work, 'data');
process.env.CLAUDE_REELS_OUTPUT = join(work, 'videos');
process.env.CLAUDE_REELS_TEST_NO_OPEN = '1';

const { saveAsset, assetDir } = await import('../../src/assets/store.ts');
const manager = await import('../../src/jobs/manager.ts');
const { FAILURE_TEXTS, assertTransition, canTransition, InvalidTransition } = await import('../../src/jobs/state.ts');
const { reelResult, importIssues } = await import('../../src/mcp/server.ts');
const { planTimeline } = await import('../../src/render/timing.ts');
const { ffmpeg } = await import('../../src/validation/ffmpeg.ts');
const { encodePng } = await import('../../src/validation/png.ts');

const clips = new Map<string, string>();
/** A real 1080×1920 H.264 MP4 of the given duration (cached). */
async function realMp4(seconds: number): Promise<string> {
  const key = seconds.toFixed(3);
  if (clips.has(key)) return clips.get(key)!;
  const dir = join(work, 'clips');
  mkdirSync(dir, { recursive: true });
  const png = join(dir, 'frame.png');
  const data = new Uint8Array(1080 * 1920 * 4).fill(180);
  writeFileSync(png, encodePng({ width: 1080, height: 1920, data }));
  const out = join(dir, `clip-${key}.mp4`);
  await ffmpeg(['-y', '-loop', '1', '-framerate', '30', '-i', png, '-t', key, '-r', '30', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', out]);
  clips.set(key, out);
  return out;
}

function photo(name: string, corrections: AssetCorrection[] = []): string {
  const id = `a${Math.random().toString(16).slice(2, 12).padEnd(10, '0')}`;
  const file = join(assetDir(id), 'media.jpg');
  writeFileSync(file, 'jpg');
  const a: Asset = { id, kind: 'image', name, file, thumb: null, width: 1600, height: 1200, durationSeconds: null, hasAlpha: false, palette: ['#335577'], source: 'user', origin: name, corrections, createdAt: new Date().toISOString() };
  saveAsset(a);
  return id;
}

function brief(photos: string[], extra: Record<string, unknown> = {}) {
  return {
    instruction: 'Przygotuj rolkę o naszych szafkach.',
    title: `Test ${Math.random().toString(16).slice(2, 8)}`,
    subject: 'Szafki',
    headline: 'Szafki na wymiar',
    callToAction: 'Zapytaj o ofertę',
    photos,
    targetSeconds: 8,
    facebookDescription: 'Szafki.',
    instagramDescription: 'Szafki.',
    language: 'pl' as const,
    music: 'none', // the built-in music only exists after a build; tested separately below
    ...extra,
  };
}

type Behaviour = (input: RenderInput, attempt: number) => Promise<Partial<RenderResult> | null>;
let attempts = 0;
let seen: Array<{ state: string; text: string }> = [];
let currentReel = '';

function snapshot(): void {
  const r = manager.getReel(currentReel);
  if (!r) return;
  const v = manager.latest(r);
  const text = manager.versionStatusText(v);
  const last = seen[seen.length - 1];
  if (!last || last.state !== v.state || last.text !== text) seen.push({ state: v.state, text });
}

/** Fake renderer: runs the behaviour, and by default returns a real verified-good MP4. */
function useRenderer(behaviour: Behaviour = async () => null): void {
  attempts = 0;
  manager.setJobDepsForTests({
    setup: async () => undefined,
    render: async (input) => {
      attempts++;
      snapshot();
      input.onProgress('render', 0.3);
      snapshot();
      const planned = planTimeline(input.config).durationSeconds;
      const override = await behaviour(input, attempts);
      snapshot();
      const video = override?.video ?? (await realMp4(planned));
      return {
        video,
        preview: '',
        cover: join(work, 'none.png'),
        folder: join(work, 'videos'),
        facebookText: 'fb',
        instagramText: 'ig',
        facebookFile: '',
        instagramFile: '',
        durationSeconds: planned,
        plannedDurationSeconds: planned,
        validation: 'passed',
        quality: { status: 'passed', checksPassed: 13, checksFailed: 0, checksSkipped: 0, failed: [] },
        adjustments: [],
        report: {} as never,
        internalDir: work,
        ...override,
      } as RenderResult;
    },
  });
}

async function run(b: ReturnType<typeof brief>) {
  const created = manager.createReel(b);
  currentReel = created.reelId;
  const timer = setInterval(snapshot, 2);
  await manager.idle();
  clearInterval(timer);
  snapshot();
  const reel = manager.getReel(created.reelId)!;
  const v = manager.latest(reel);
  return { reel, v, result: reelResult(reel, v, null) };
}

const failureShown = () => seen.filter((s) => FAILURE_TEXTS.some((f) => s.text.includes(f)));

beforeAll(async () => {
  await realMp4(8); // warm up FFmpeg once
}, 120_000);

beforeEach(() => {
  seen = [];
});

afterAll(() => {
  manager.setJobDepsForTests(null);
  cleanup(work);
});

describe('state machine', () => {
  it('allows only forward transitions and nothing after a terminal state', () => {
    expect(canTransition('RENDERING', 'VERIFYING')).toBe(true);
    expect(canTransition('RENDERING', 'RENDERING')).toBe(false);
    for (const terminal of ['COMPLETED', 'FAILED', 'CANCELLED'] as const) {
      for (const next of ['VALIDATING', 'RENDERING', 'COMPLETED', 'FAILED'] as const) expect(canTransition(terminal, next)).toBe(false);
    }
    expect(() => assertTransition('FAILED', 'RENDERING')).toThrow(InvalidTransition);
  });
});

describe('reel jobs', () => {
  it('successful rendering without warnings', async () => {
    useRenderer();
    const { v, result } = await run(brief([photo('a.jpg'), photo('b.jpg'), photo('c.jpg')]));
    expect(v.state).toBe('COMPLETED');
    expect(v.warnings).toEqual([]);
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({ state: 'COMPLETED', ready: true, progress: 1, errors: [], warnings: [], quality: { status: 'passed' } });
    expect(result.structuredContent.outputPath).toMatch(/\.mp4$/);
    expect(result.structuredContent.statusText).toBe('Gotowe! Twoja rolka jest gotowa.');
    expect(seen.map((s) => s.state)).toEqual(expect.arrayContaining(['RENDERING', 'COMPLETED']));
    expect(seen.find((s) => s.state === 'RENDERING')!.text).toBe('Trwa tworzenie rolki.');
    expect(failureShown()).toEqual([]);
  });

  it('successful rendering with warnings: an unusable photo is skipped', async () => {
    useRenderer();
    const { v, result } = await run(brief([photo('a.jpg'), photo('b.jpg'), 'a0000000000']));
    expect(v.state).toBe('COMPLETED');
    expect(v.warnings.map((w) => w.code)).toEqual(['media-skipped']);
    expect(v.warnings[0]!.level).toBe('WARNING');
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent.statusText).toBe('Rolka została utworzona. Niektóre materiały zostały pominięte lub automatycznie dostosowane.');
    const text = (result.content[0] as { text: string }).text;
    expect(text).toMatch(/is ready/);
    expect(text).not.toMatch(/could not be created/);
    expect(failureShown()).toEqual([]);
  });

  it('missing optional branding is information only', async () => {
    useRenderer();
    const { v, result } = await run(brief([photo('a.jpg'), photo('b.jpg')]));
    expect(v.state).toBe('COMPLETED');
    expect(v.info.map((i) => i.code)).toEqual(expect.arrayContaining(['no-logo', 'no-brand']));
    expect(v.info.every((i) => i.level === 'INFO')).toBe(true);
    expect(v.warnings).toEqual([]);
    expect(result.structuredContent.statusText).toBe('Gotowe! Twoja rolka jest gotowa.');
  });

  it('unavailable built-in music is a warning: the reel is made without music', async () => {
    useRenderer();
    const { APP_ROOT } = await import('../../src/deps/paths.ts');
    const { existsSync } = await import('node:fs');
    const built = existsSync(join(APP_ROOT, 'dist', 'music', 'upbeat.m4a')) || existsSync(join(APP_ROOT, 'music', 'upbeat.m4a'));
    const { v, result } = await run(brief([photo('a.jpg'), photo('b.jpg')], { music: 'upbeat' }));
    expect(v.state).toBe('COMPLETED');
    expect(result.isError).toBeUndefined();
    expect(v.warnings.map((w) => w.code)).toEqual(built ? [] : ['music-unavailable']);
    expect(failureShown()).toEqual([]);
  });

  it('a requested logo that cannot be used is a warning, not a failure', async () => {
    useRenderer();
    const { v, result } = await run(brief([photo('a.jpg'), photo('b.jpg')], { logo: 'a1111111111' }));
    expect(v.state).toBe('COMPLETED');
    expect(v.warnings.map((w) => w.code)).toEqual(['logo-unusable']);
    expect(result.isError).toBeUndefined();
    expect(failureShown()).toEqual([]);
  });

  it('unsupported individual media files are warnings while others remain', async () => {
    const issues = importIssues([{ file: 'C:/x/notatki.txt', reason: 'unsupported' }], 3, 'pl');
    expect(issues).toEqual([{ level: 'WARNING', code: 'import.unsupported', message: 'Pominięto plik „notatki.txt” – ten format nie jest obsługiwany.' }]);
    expect(importIssues([{ file: 'C:/x/notatki.txt', reason: 'unsupported' }], 0, 'pl')[0]!.level).toBe('ERROR');
    // A photo id used as a video clip is skipped too.
    useRenderer();
    const p = photo('a.jpg');
    const { v } = await run(brief([photo('b.jpg'), photo('c.jpg')], { clips: [p] }));
    expect(v.state).toBe('COMPLETED');
    expect(v.warnings.map((w) => w.code)).toEqual(['media-skipped']);
  });

  it('no usable media at all is a blocking error', async () => {
    useRenderer();
    const { v, result } = await run(brief(['a2222222222', 'a3333333333']));
    expect(v.state).toBe('FAILED');
    expect(v.errors.map((e) => e.code)).toEqual(['no-media']);
    expect(result.isError).toBe(true);
    expect(attempts).toBe(0);
  });

  it('automatic image corrections are reported; visible ones change the summary', async () => {
    useRenderer();
    const resizedOnly = await run(brief([photo('duze.jpg', ['image-resized']), photo('b.jpg')]));
    expect(resizedOnly.v.corrections.map((c) => c.code)).toEqual(['image-resized']);
    expect(resizedOnly.result.structuredContent.statusText).toBe('Gotowe! Twoja rolka jest gotowa.');
    const converted = await run(brief([photo('zdjecie.webp', ['image-converted', 'image-resized']), photo('b.jpg')]));
    expect(converted.v.state).toBe('COMPLETED');
    expect(converted.v.corrections.map((c) => c.code).sort()).toEqual(['image-converted', 'image-resized']);
    expect(converted.result.structuredContent.statusText).toMatch(/automatycznie dostosowane/);
  });

  it('recoverable rendering problems show the recovery message, never a failure', async () => {
    useRenderer(async (input) => {
      input.onProgress('retry', 0); // text did not fit: rendered again with smaller type
      snapshot();
      return { adjustments: ['text-smaller'] };
    });
    const { v } = await run(brief([photo('a.jpg'), photo('b.jpg')]));
    expect(v.state).toBe('COMPLETED');
    expect(v.corrections.map((c) => c.code)).toEqual(['text-smaller']);
    expect(seen.some((s) => s.state === 'RENDERING' && s.text === 'Wykryto problem z jednym z materiałów. Trwa automatyczne dostosowanie.')).toBe(true);
    expect(failureShown()).toEqual([]);
  });

  it('successful rendering after a retry', async () => {
    useRenderer(async (input, attempt) => {
      if (attempt === 1) throw new Error('Target closed (browser crashed)');
      expect(input.safeMode).toBe(true);
      return null;
    });
    const { v, result } = await run(brief([photo('a.jpg'), photo('b.jpg')]));
    expect(attempts).toBe(2);
    expect(v.state).toBe('COMPLETED');
    expect(v.warnings.map((w) => w.code)).toEqual(['render-retried']);
    expect(result.isError).toBeUndefined();
    expect(seen.some((s) => s.state === 'FAILED')).toBe(false);
    expect(failureShown()).toEqual([]);
  });

  it('unrecoverable rendering failure: FAILED only after the last attempt, and it stays FAILED', async () => {
    let late: RenderInput | null = null;
    useRenderer(async (input) => {
      late = input;
      throw new Error('renderer crashed');
    });
    const { reel, v, result } = await run(brief([photo('a.jpg'), photo('b.jpg')]));
    expect(attempts).toBe(2);
    expect(v.state).toBe('FAILED');
    expect(v.errors.map((e) => e.code)).toEqual(['render']);
    expect(result.isError).toBe(true);
    expect(result.structuredContent.statusText).toMatch(/^Nie udało się utworzyć rolki\. /);
    // Before the last attempt failed, nothing announced a failure.
    const firstFailure = seen.findIndex((s) => s.state === 'FAILED');
    expect(seen.slice(0, firstFailure).some((s) => FAILURE_TEXTS.some((f) => s.text.includes(f)))).toBe(false);
    // A late progress update from the dead renderer does not revive the job.
    late!.onProgress('render', 0.9);
    expect(manager.latest(manager.getReel(reel.reelId)!).state).toBe('FAILED');
  });

  it('a missing component is not retried', async () => {
    const { SetupError } = await import('../../src/deps/browser.ts');
    useRenderer(async () => {
      throw new SetupError('offline');
    });
    const { v } = await run(brief([photo('a.jpg'), photo('b.jpg')]));
    expect(attempts).toBe(1);
    expect(v.state).toBe('FAILED');
    expect(v.errors[0]!.code).toBe('setup');
  });

  it('missing or corrupted output file fails verification', async () => {
    useRenderer(async () => ({ video: join(work, 'does-not-exist.mp4') }));
    const missing = await run(brief([photo('a.jpg'), photo('b.jpg')]));
    expect(missing.v.state).toBe('FAILED');
    expect(missing.v.errors[0]!.code).toBe('output.missing');
    expect(missing.result.structuredContent.ready).toBe(false);

    const broken = join(work, 'broken.mp4');
    writeFileSync(broken, 'this is not a video');
    useRenderer(async () => ({ video: broken }));
    const corrupted = await run(brief([photo('a.jpg'), photo('b.jpg')]));
    expect(corrupted.v.errors[0]!.code).toBe('output.unreadable');

    const empty = join(work, 'empty.mp4');
    writeFileSync(empty, '');
    useRenderer(async () => ({ video: empty }));
    expect((await run(brief([photo('a.jpg'), photo('b.jpg')]))).v.errors[0]!.code).toBe('output.empty');
  });

  it('a file with the wrong duration fails verification', async () => {
    useRenderer(async () => ({ video: await realMp4(3) }));
    const { v } = await run(brief([photo('a.jpg'), photo('b.jpg')]));
    expect(v.state).toBe('FAILED');
    expect(v.errors[0]!.code).toBe('output.duration');
  });

  it('quality verification failure', async () => {
    useRenderer(async () => ({ validation: 'failed', quality: { status: 'failed', checksPassed: 11, checksFailed: 2, checksSkipped: 0, failed: ['frames.black', 'audio.clipping'] } }));
    const { v, result } = await run(brief([photo('a.jpg'), photo('b.jpg')]));
    expect(v.state).toBe('FAILED');
    expect(v.errors[0]!.code).toBe('quality.failed');
    expect(result.structuredContent.statusText).toBe('Nie udało się utworzyć rolki. Film nie przeszedł kontroli jakości. Spróbuj ponownie.');
  });

  it('the tool call returns at once while a long render continues (no time limit)', async () => {
    let release: () => void = () => undefined;
    useRenderer(async () => {
      await new Promise<void>((r) => (release = r));
      return null;
    });
    const created = manager.createReel(brief([photo('a.jpg'), photo('b.jpg')]));
    currentReel = created.reelId;
    const t0 = Date.now();
    const v = (await manager.waitForStart(created.reelId))!;
    expect(Date.now() - t0).toBeLessThan(3500);
    const shown = reelResult(manager.getReel(created.reelId)!, v, null);
    expect(shown.isError).toBeUndefined();
    expect(shown.structuredContent.ready).toBe(false);
    expect((shown.content[0] as { text: string }).text).toMatch(/is being created/);
    expect((shown.content[0] as { text: string }).text).not.toMatch(/is ready|could not|cannot be created/);
    expect(['PREPARING', 'RENDERING']).toContain(v.state);
    // However long the render takes, the job stays in progress until it really ends.
    await new Promise((r) => setTimeout(r, 1500));
    expect(manager.latest(manager.getReel(created.reelId)!).state).toBe('RENDERING');
    release();
    await manager.idle();
    expect(manager.latest(manager.getReel(created.reelId)!).state).toBe('COMPLETED');
  });

  it('cancelling stops the job; a render that finishes later does not complete it', async () => {
    let release: () => void = () => undefined;
    useRenderer(async () => {
      await new Promise<void>((r) => (release = r));
      return null;
    });
    const created = manager.createReel(brief([photo('a.jpg'), photo('b.jpg')]));
    currentReel = created.reelId;
    while (manager.latest(manager.getReel(created.reelId)!).state !== 'RENDERING') await new Promise((r) => setTimeout(r, 5));
    expect(manager.cancelReel(created.reelId)).toBe(true);
    release();
    await manager.idle();
    const v = manager.latest(manager.getReel(created.reelId)!);
    expect(v.state).toBe('CANCELLED');
    expect(reelResult(manager.getReel(created.reelId)!, v, null).isError).toBeUndefined();
  });
});

describe('status read by another server process (concurrent and delayed updates)', () => {
  let child: ChildProcess;

  function writeForeign(reelId: string, pid: number, startedAt = new Date().toISOString()): void {
    const reel: Reel = {
      reelId,
      title: 'Obca',
      createdAt: new Date().toISOString(),
      versions: [{ version: 1, state: 'RENDERING', recovering: false, firstSetup: false, progress: 0.4, brief: brief([]) as never, language: 'pl', errors: [], warnings: [], info: [], corrections: [], attempts: 1, owner: { instance: 'another-process', pid, startedAt }, startedAt }],
    };
    mkdirSync(join(work, 'data', 'reels'), { recursive: true });
    writeFileSync(join(work, 'data', 'reels', `${reelId}.json`), JSON.stringify(reel));
  }

  it('shows the live state of a reel rendered by another process, then its interruption only when that process is gone', async () => {
    child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
    await new Promise((r) => setTimeout(r, 200));
    writeForeign('rabcdef01', child.pid!);
    const live = manager.latest(manager.getReel('rabcdef01')!);
    expect(live.state).toBe('RENDERING');
    expect(manager.versionStatusText(live)).toBe('Trwa tworzenie rolki.');
    // The owner finishes: the reader sees the new state on the next read (no stale cache).
    const done = JSON.parse(JSON.stringify(manager.getReel('rabcdef01'))) as Reel;
    done.versions[0]!.state = 'COMPLETED';
    writeFileSync(join(work, 'data', 'reels', 'rabcdef01.json'), JSON.stringify(done));
    expect(manager.latest(manager.getReel('rabcdef01')!).state).toBe('COMPLETED');
    // A running job whose owner process has exited is reported as interrupted.
    writeForeign('rabcdef02', child.pid!);
    child.kill();
    await new Promise((r) => child.once('exit', r));
    const gone = manager.latest(manager.getReel('rabcdef02')!);
    expect(gone.state).toBe('FAILED');
    expect(gone.errors[0]!.code).toBe('interrupted');
  });

  it('has no time limit: a render running for hours in a live process is still in progress', () => {
    writeForeign('rabcdef03', process.pid, new Date(Date.now() - 5 * 3600_000).toISOString());
    const v = manager.latest(manager.getReel('rabcdef03')!);
    expect(v.state).toBe('RENDERING');
    expect(manager.versionStatusText(v)).toBe('Trwa tworzenie rolki.');
  });

  it('knows whether the chat window is still asking for updates (delivery fallback)', () => {
    expect(manager.uiActive('rabcdef05')).toBe(false); // no window: the video opens in the player
    manager.markUiSeen('rabcdef05');
    expect(manager.uiActive('rabcdef05')).toBe(true);
    expect(manager.uiActive('rabcdef05', -1)).toBe(false); // quiet window
  });

  it('marking the view as seen never overwrites the owner’s record', () => {
    writeForeign('rabcdef04', process.pid);
    manager.markUiSeen('rabcdef04');
    expect(manager.latest(manager.getReel('rabcdef04')!).state).toBe('RENDERING');
  });
});
