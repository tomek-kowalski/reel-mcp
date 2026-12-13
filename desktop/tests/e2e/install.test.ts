import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { cleanup, connect, ROOT, tempDir, text, type Connected } from '../helpers.ts';
import { ffprobe } from '../../src/validation/ffmpeg.ts';

/**
 * Installation test on a "clean" machine profile: the packed .mcpb is unpacked the way Claude
 * Desktop installs it, and started with a PATH that contains no Node.js, npm or FFmpeg, an empty
 * data folder (no rendering browser yet) and an empty Videos folder. Only the Node binary that runs
 * the server is passed explicitly — Claude Desktop ships its own Node.js the same way.
 * Set CLAUDE_REELS_MCPB to test a specific file; otherwise the newest file in releases/ is used.
 */
const releases = join(ROOT, 'releases');
const mcpbFile =
  process.env.CLAUDE_REELS_MCPB ??
  (existsSync(releases)
    ? readdirSync(releases)
        .filter((f) => f.endsWith(`${process.platform}-${process.arch}.mcpb`))
        .map((f) => join(releases, f))
        .sort()
        .pop()
    : undefined);

let work: string;
let conn: Connected;

function cleanPath(): string {
  // Keep only system folders; drop anything providing node, npm or ffmpeg.
  return (process.env.PATH ?? '')
    .split(delimiter)
    .filter((p) => !/node|npm|ffmpeg|nvm|volta|fnm|git[\\/]usr/i.test(p))
    .join(delimiter);
}

beforeAll(async () => {
  if (!mcpbFile) throw new Error('No packed extension in desktop/releases — run "npm run build && npm run pack" first');
  work = tempDir('claude-reels-install-');
  const ext = join(work, 'extension');
  const mcpbCli = join(ROOT, 'node_modules', '@anthropic-ai', 'mcpb', 'dist', 'cli', 'cli.js');
  const r = spawnSync(process.execPath, [mcpbCli, 'unpack', mcpbFile, ext], { encoding: 'utf8' });
  expect(r.status, r.stderr).toBe(0);
  const env: Record<string, string> = {
    PATH: cleanPath(),
    SystemRoot: process.env.SystemRoot ?? '',
    TEMP: join(work, 'tmp'),
    TMP: join(work, 'tmp'),
    USERPROFILE: join(work, 'home'),
    HOME: join(work, 'home'),
    LOCALAPPDATA: join(work, 'home', 'AppData', 'Local'),
    APPDATA: join(work, 'home', 'AppData', 'Roaming'),
    CLAUDE_REELS_DATA: join(work, 'data'),
    CLAUDE_REELS_OUTPUT: join(work, 'videos'),
    CLAUDE_REELS_TEST_NO_OPEN: '1',
  };
  for (const d of ['tmp', 'home']) spawnSync(process.execPath, ['-e', `require('fs').mkdirSync(${JSON.stringify(join(work, d))},{recursive:true})`]);
  const manifest = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8')) as { server: { entry_point: string } };
  // Minimal Windows system variables, nothing from the developer environment.
  for (const k of ['PATHEXT', 'ComSpec', 'SystemDrive', 'windir', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS']) if (process.env[k]) env[k] = process.env[k]!;
  conn = await connect(env, join(ext, manifest.server.entry_point), { inherit: false });
}, 300_000);

afterAll(async () => {
  await conn?.close();
  if (work) cleanup(work);
});

describe('installation from the packed extension on a clean profile', () => {
  it('starts and lists the tools', async () => {
    const tools = (await conn.client.listTools()).tools.map((t) => t.name);
    expect(tools).toEqual(expect.arrayContaining(['add_media', 'create_reel', 'revise_reel', 'save_reel', 'remember_brand', 'analyze_website']));
  });

  it('downloads its own components on first use and produces a validated MP4', async () => {
    const photos = join(ROOT, 'examples', 'demo-photos');
    const media = await conn.client.callTool({ name: 'add_media', arguments: { paths: readdirSync(photos).slice(0, 3).map((f) => join(photos, f)) } }, { timeout: 900_000 });
    const ids = [...text(media as never).matchAll(/(a[0-9a-f]{10}):/g)].map((m) => m[1]!);
    expect(ids).toHaveLength(3);
    const created = await conn.client.callTool(
      {
        name: 'create_reel',
        arguments: {
          instruction: 'Make a short reel about our cabinets.',
          title: 'Install test',
          subject: 'Cabinets',
          headline: 'Cabinets made to measure',
          callToAction: 'Visit our shop',
          photos: ids,
          targetSeconds: 8,
          facebookDescription: 'Our cabinets.',
          instagramDescription: 'Our cabinets.',
        },
      },
      { timeout: 900_000 },
    );
    const reelId = (created as { structuredContent: { reelId: string } }).structuredContent.reelId;
    let status = '';
    for (let i = 0; i < 300; i++) {
      status = text((await conn.client.callTool({ name: 'reel_status', arguments: { reelId } })) as never);
      if (!/being created/.test(status)) break;
      await new Promise((r) => setTimeout(r, 3000));
    }
    expect(status).toMatch(/is ready/);
    expect(status).toMatch(/Quality check: passed/);
    const folder = join(work, 'videos', 'install-test');
    const mp4 = readdirSync(folder).find((f) => f.endsWith('.mp4'))!;
    const p = await ffprobe(join(folder, mp4));
    const v = p.streams.find((s) => s.codec_type === 'video')!;
    expect([v.codec_name, v.width, v.height, v.pix_fmt]).toEqual(['h264', 1080, 1920, 'yuv420p']);
    // The rendering browser was downloaded into the app's own data folder.
    expect(existsSync(join(work, 'data', '.remotion'))).toBe(true);
  });
});
