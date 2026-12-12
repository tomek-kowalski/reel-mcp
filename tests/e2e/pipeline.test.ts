import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ffprobe } from '../../plugins/reels/core/src/ffmpeg.ts';
import { decodePng, imageStats } from '../../plugins/reels/core/src/png.ts';
import { cleanup, LAUNCHER, readJson, REPO, tempDir, writeJson } from '../helpers.ts';

/**
 * Full pipeline through the CLI, exactly as the skills run it:
 * local demo app → Playwright recording → project config → Remotion render → frames → FFprobe validation,
 * then a revision that re-renders while re-using the recording.
 */
let server: Server;
let baseUrl: string;
let cwd: string;
let home: string;
const projectDir = () => join(cwd, 'reels-projects', 'e2e-demo');

/** Runs the CLI asynchronously: the demo server lives in this process and must keep serving. */
function reels(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [LAUNCHER, ...args], { cwd, env: { ...process.env, REELS_HOME: home, REELS_PROJECTS_DIR: '' } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString('utf8')));
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString('utf8')));
    child.on('close', (code) => resolve({ code: code ?? -1, stdout, stderr }));
  });
}

beforeAll(async () => {
  const mod = (await import(pathToFileURL(join(REPO, 'examples', 'demo-configurator', 'server.mjs')).href)) as { startServer: (p: number) => Promise<Server> };
  server = await mod.startServer(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  cwd = tempDir('reels-e2e-');
  home = tempDir('reels-e2e-home-');
});

afterAll(() => {
  server?.close();
  cleanup(cwd);
  cleanup(home);
});

describe('end-to-end: record → configure → render → validate', () => {
  it('creates a project from a template', async () => {
    const r = await reels(['init', 'e2e-demo', '--template', 'product-demo', '--lang', 'en', '--languages', 'en,pl', '--brand', 'demo-studio', '--json']);
    expect(r.code, r.stderr).toBe(0);
    expect(existsSync(join(projectDir(), 'project.json'))).toBe(true);
    // The template leaves texts empty on purpose; validation must say so.
    const v = await reels(['validate-config', 'e2e-demo', '--json']);
    expect(v.code).toBe(1);
    expect(JSON.parse(v.stdout).errors.map((e: { code: string }) => e.code)).toContain('text.empty');
  });

  it('generates the video configuration', async () => {
    const example = readJson<Record<string, unknown> & { recordings: Array<Record<string, unknown>> }>(join(REPO, 'examples', 'demo-configurator-reel', 'project.json'));
    example.id = 'e2e-demo';
    example.languages = ['en', 'pl'];
    example.recordings[0]!.url = baseUrl;
    writeJson(join(projectDir(), 'project.json'), example);
  });

  it('records real interactions with the local demo application', async () => {
    const r = await reels(['record', 'e2e-demo', '--json']);
    expect(r.code, r.stderr).toBe(0);
    const [rec] = JSON.parse(r.stdout) as Array<{ video: string; cached: boolean; durationSeconds: number; warnings: string[] }>;
    expect(rec!.cached).toBe(false);
    expect(rec!.durationSeconds).toBeGreaterThan(8);
    const timeline = readJson<{ events: Array<{ type: string; label?: string }> }>(join(projectDir(), 'recordings', 'configurator.timeline.json'));
    expect(timeline.events.filter((e) => e.type === 'click').length).toBeGreaterThanOrEqual(3);
    const poster = decodePng(readFileSync(join(projectDir(), 'recordings', 'configurator', 'poster.png')));
    expect(imageStats(poster).stdLuma).toBeGreaterThan(10); // a rendered page, not a blank frame
  });

  it('validates the configuration', async () => {
    const r = await reels(['validate-config', 'e2e-demo', '--json']);
    expect(r.code, r.stdout + r.stderr).toBe(0);
    expect(JSON.parse(r.stdout).status).toBe('passed');
  });

  it('renders a real full-resolution MP4 and validates it with FFprobe and frame checks', async () => {
    const r = await reels(['render', 'e2e-demo', '--lang', 'pl', '--quality', 'standard', '--json']);
    expect(r.code, r.stdout + r.stderr).toBe(0);
    const out = JSON.parse(r.stdout) as { variants: Array<{ video: string; validationStatus: string }> };
    expect(out.variants).toHaveLength(1);
    expect(out.variants[0]).toMatchObject({ video: 'reel-pl.mp4', validationStatus: 'passed' });
    const p = await ffprobe(join(projectDir(), 'output', 'reel-pl.mp4'));
    const v = p.streams.find((s) => s.codec_type === 'video')!;
    expect([v.codec_name, v.width, v.height, v.pix_fmt, v.avg_frame_rate]).toEqual(['h264', 1080, 1920, 'yuv420p', '30/1']);
    const report = readJson<{ status: string; variants: { pl: { frames: string[]; checks: Array<{ id: string; status: string }> } } }>(join(projectDir(), 'output', 'validation.json'));
    expect(report.status).toBe('passed');
    expect(report.variants.pl.frames).toHaveLength(8);
    for (const f of report.variants.pl.frames) expect(imageStats(decodePng(readFileSync(f))).meanLuma).toBeGreaterThan(5);
    expect(report.variants.pl.checks.find((c) => c.id === 'layout.probe')!.status).toBe('passed');
    expect(existsSync(join(projectDir(), 'output', 'cover-pl.png'))).toBe(true);
    expect(readJson<{ approval: { required: boolean } }>(join(projectDir(), 'output', 'publish-manifest.json')).approval.required).toBe(true);
  });

  it('revises the project into a 15-second version and re-uses the recording', async () => {
    const rev = await reels(['revise', 'e2e-demo', '--ops', JSON.stringify([{ op: 'fit-duration', seconds: 15 }]), '--json']);
    expect(rev.code, rev.stderr).toBe(0);
    expect(JSON.parse(rev.stdout).preservedRecordings).toEqual(['recordings/configurator.mp4']);
    const rec = await reels(['record', 'e2e-demo', '--json']);
    expect((JSON.parse(rec.stdout) as Array<{ cached: boolean }>)[0]!.cached).toBe(true);
    const r = await reels(['render', 'e2e-demo', '--lang', 'en', '--quality', 'draft', '--json']);
    expect(r.code, r.stdout + r.stderr).toBe(0);
    const p = await ffprobe(join(projectDir(), 'output', 'reel-en.mp4'));
    expect(Number(p.format.duration)).toBeCloseTo(15, 0);
  });
});
