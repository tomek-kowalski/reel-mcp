import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { cleanup, connect, ROOT, tempDir, text, type Connected } from '../helpers.ts';
import { ffprobe } from '../../src/validation/ffmpeg.ts';
import { makeVideoFixtures, type ClipFixture } from '../fixtures/make-videos.ts';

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
let clips: Record<string, ClipFixture>;
/** The Windows package carries its own rendering browser (no download on first use). */
const bundlesBrowser = process.platform === 'win32';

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
    CLAUDE_REELS_TEST_SAVE_DIR: join(work, 'saved'),
  };
  clips = await makeVideoFixtures(join(work, 'Moje filmy'));
  for (const d of ['tmp', 'home', 'saved']) spawnSync(process.execPath, ['-e', `require('fs').mkdirSync(${JSON.stringify(join(work, d))},{recursive:true})`]);
  const manifest = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8')) as { server: { entry_point: string; mcp_config: { env: Record<string, string> } } };
  // Claude Desktop substitutes ${__dirname} in the manifest's environment the same way.
  for (const [k, v] of Object.entries(manifest.server.mcp_config.env ?? {})) env[k] = v.replace('${__dirname}', ext);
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

  it('includes the rendering browser on Windows', () => {
    if (!bundlesBrowser) return;
    const manifest = JSON.parse(readFileSync(join(work, 'extension', 'manifest.json'), 'utf8')) as { server: { mcp_config: { env: Record<string, string> } } };
    expect(manifest.server.mcp_config.env.CLAUDE_REELS_BROWSER).toBe('${__dirname}/browser/chrome-headless-shell.exe');
    expect(existsSync(join(work, 'extension', 'browser', 'chrome-headless-shell.exe'))).toBe(true);
  });

  it('makes a reel from photos and MP4 videos without downloading anything, and saves it', async () => {
    const photos = join(ROOT, 'examples', 'demo-photos');
    const media = await conn.client.callTool({ name: 'add_media', arguments: { paths: [...readdirSync(photos).slice(0, 3).map((f) => join(photos, f)), clips.horizontal!.file, clips.phone!.file] } }, { timeout: 900_000 });
    const s = (media as { structuredContent: { assets: Array<{ id: string; kind: string }>; problems: string[] } }).structuredContent;
    expect(s.problems).toEqual([]);
    const photoIds = s.assets.filter((a) => a.kind === 'image').map((a) => a.id);
    const clipIds = s.assets.filter((a) => a.kind === 'video').map((a) => a.id);
    expect([photoIds.length, clipIds.length]).toEqual([3, 2]);
    const created = await conn.client.callTool(
      {
        name: 'create_reel',
        arguments: {
          instruction: 'Make a short reel about our cabinets from these photos and videos.',
          title: 'Install test',
          subject: 'Cabinets',
          headline: 'Cabinets made to measure',
          callToAction: 'Visit our shop',
          photos: photoIds,
          clips: clipIds,
          targetSeconds: 14,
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
    const v = p.streams.find((st) => st.codec_type === 'video')!;
    expect([v.codec_name, v.width, v.height, v.pix_fmt]).toEqual(['h264', 1080, 1920, 'yuv420p']);
    // Windows: the bundled browser rendered it, nothing was downloaded into the data folder.
    expect(existsSync(join(work, 'data', '.remotion'))).toBe(!bundlesBrowser);

    // Export: "Save video" writes the MP4 to the place chosen in the Save-as window.
    const saved = await conn.client.callTool({ name: 'save_reel', arguments: { reelId } }, { timeout: 120_000 });
    expect(text(saved as never)).not.toMatch(/error|could not/i);
    const out = readdirSync(join(work, 'saved')).filter((f) => f.endsWith('.mp4'));
    expect(out).toHaveLength(1);
    const q = await ffprobe(join(work, 'saved', out[0]!));
    expect(q.streams.find((st) => st.codec_type === 'video')!.height).toBe(1920);

    if (bundlesBrowser) {
      // Chrome and FFmpeg ran from a copy in the data folder, not from the extension folder.
      expect(readdirSync(join(work, 'data', 'runtime')).some((n) => n.startsWith('browser-'))).toBe(true);
      expect(readdirSync(join(work, 'data', 'runtime')).some((n) => n.startsWith('compositor-'))).toBe(true);
      // Claude Desktop must be able to replace the extension folder at any time (update): with the
      // server still running, nothing in it may be locked. (In real use, a locked browser left a
      // broken extension without its manifest.)
      const ext = join(work, 'extension');
      renameSync(ext, `${ext}-update`);
      renameSync(`${ext}-update`, ext);
    }
  });
});
