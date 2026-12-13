import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, connect, ROOT, tempDir, text } from '../helpers.ts';
import { ffprobe } from '../../src/validation/ffmpeg.ts';
import { windowsPowerShellEnv } from '../../build/signing.ts';

/**
 * Runs the real Windows installer (Claude-Reels-Setup-x64.exe) silently on a clean profile:
 * PATH without Node.js, npm, FFmpeg or Git, and a simulated Claude Desktop whose config files live
 * in a temp folder (the developer's real Claude settings are never touched).
 */
const SETUP = process.env.CLAUDE_REELS_SETUP ?? join(ROOT, 'releases', 'Claude-Reels-Setup-x64.exe');
const windows = process.platform === 'win32' && existsSync(SETUP);

let work: string;
const appDir = () => join(work, 'Programs', 'ClaudeReels');
const cfgA = () => join(work, 'claude-pkg', 'claude_desktop_config.json');
const cfgB = () => join(work, 'claude-roaming', 'claude_desktop_config.json');

function cleanEnv(fake: Record<string, unknown>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    PATH: [join(process.env.SystemRoot ?? 'C:\\Windows', 'System32'), process.env.SystemRoot ?? 'C:\\Windows', join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0')].join(';'),
    SystemRoot: process.env.SystemRoot,
    SystemDrive: process.env.SystemDrive,
    windir: process.env.windir,
    ComSpec: process.env.ComSpec,
    PATHEXT: process.env.PATHEXT,
    TEMP: join(work, 'tmp'),
    TMP: join(work, 'tmp'),
    USERPROFILE: process.env.USERPROFILE,
    LOCALAPPDATA: join(work, 'LocalAppData'),
    APPDATA: join(work, 'AppData'),
    CLAUDE_REELS_FAKE_CLAUDE: JSON.stringify(fake),
  };
  return env;
}

function setup(fake: Record<string, unknown>, extra: string[] = []): { code: number; log: string } {
  const log = join(work, `setup-${Date.now()}.log`);
  const r = spawnSync(SETUP, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/NOLAUNCH=1', `/DIR=${appDir()}`, `/LOG=${log}`, ...extra], { env: cleanEnv(fake), timeout: 900_000 });
  return { code: r.status ?? -1, log: existsSync(log) ? readFileSync(log, 'utf8') : '' };
}

const claude = () => ({ variant: 'msix', version: '19.9903.1.0', configPaths: [cfgA(), cfgB()] });

beforeAll(() => {
  if (!windows) return;
  work = tempDir('claude-reels-setup-');
  for (const d of ['tmp', 'LocalAppData', 'AppData', 'claude-pkg']) mkdirSync(join(work, d), { recursive: true });
});

afterAll(() => {
  // The uninstaller removes itself a moment after exiting; a locked leftover in %TEMP% is harmless.
  try {
    if (work) cleanup(work);
  } catch {
    // ignore
  }
});

describe.runIf(windows)('Windows installer (clean profile)', () => {
  it('stops with a clear message when Claude Desktop is not installed', () => {
    const r = setup({ installed: false });
    expect(r.code).not.toBe(0);
    expect(r.log).toMatch(/Claude Desktop not ready: claude-missing/);
    expect(existsSync(join(appDir(), 'app'))).toBe(false);
  });

  it('stops when Claude Desktop is too old', () => {
    const r = setup({ variant: 'exe', version: '0.6.0', configPaths: [cfgA()] });
    expect(r.code).not.toBe(0);
    expect(r.log).toMatch(/claude-too-old/);
  });

  it('does not install anything when Claude\'s settings file is damaged', () => {
    writeFileSync(cfgA(), '{ "mcpServers": ');
    const r = setup(claude());
    expect(r.code).not.toBe(0);
    expect(readFileSync(cfgA(), 'utf8')).toBe('{ "mcpServers": ');
    expect(existsSync(join(appDir(), 'app', 'dist'))).toBe(false);
  });

  it('installs without Node.js, npm, FFmpeg or Git and keeps existing settings and servers', () => {
    writeFileSync(cfgA(), JSON.stringify({ globalShortcut: 'Alt+Space', mcpServers: { filesystem: { command: 'npx', args: ['-y', 'x'] } } }, null, 2));
    const r = setup(claude());
    expect(r.code, r.log.slice(-3000)).toBe(0);
    expect(r.log).toMatch(/configure verify[\s\S]*"code": "ok"/);
    const a = JSON.parse(readFileSync(cfgA(), 'utf8')) as { globalShortcut: string; mcpServers: Record<string, { command: string; args: string[] }> };
    expect(a.globalShortcut).toBe('Alt+Space');
    expect(a.mcpServers.filesystem).toEqual({ command: 'npx', args: ['-y', 'x'] });
    expect(a.mcpServers['claude-reels']!.command).toBe(join(appDir(), 'runtime', 'node.exe'));
    expect(existsSync(cfgB())).toBe(true);
    for (const f of ['runtime\\node.exe', 'browser\\chrome-headless-shell.exe', 'app\\dist\\server\\index.js', 'app\\node_modules\\@remotion\\compositor-win32-x64-msvc\\ffmpeg.exe', 'licenses\\THIRD-PARTY-NOTICES.txt', 'unins000.exe']) {
      expect(existsSync(join(appDir(), f)), f).toBe(true);
    }
  });

  // Set by the CI signing self-test (and usable for releases): installed executables, including the
  // uninstaller Inno Setup generates, carry the expected signature.
  it.runIf(!!process.env.REELS_EXPECT_SIGNED_THUMBPRINT)('installs signed executables', () => {
    const files = ['unins000.exe', 'browser\\chrome-headless-shell.exe', 'app\\node_modules\\@remotion\\compositor-win32-x64-msvc\\ffmpeg.exe', 'app\\node_modules\\@remotion\\compositor-win32-x64-msvc\\remotion.exe'];
    const script = files.map((f) => `(Get-AuthenticodeSignature -LiteralPath '${join(appDir(), f)}').SignerCertificate.Thumbprint`).join(';');
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', env: windowsPowerShellEnv() });
    const thumbs = r.stdout.trim().split(/\r?\n/);
    expect(thumbs).toEqual(files.map(() => process.env.REELS_EXPECT_SIGNED_THUMBPRINT!.toUpperCase()));
  });

  it('creates a real reel with the installed application only', async () => {
    const entry = (JSON.parse(readFileSync(cfgA(), 'utf8')) as { mcpServers: Record<string, { command: string; args: string[]; env: Record<string, string> }> }).mcpServers['claude-reels']!;
    const env = { ...(cleanEnv({}) as Record<string, string>), ...entry.env, CLAUDE_REELS_DATA: join(work, 'data'), CLAUDE_REELS_OUTPUT: join(work, 'videos'), CLAUDE_REELS_TEST_NO_OPEN: '1' };
    delete (env as Record<string, string | undefined>).CLAUDE_REELS_FAKE_CLAUDE;
    const conn = await connect(env, entry.args[0]!, { inherit: false, nodeBinary: entry.command });
    try {
      const photos = join(ROOT, 'examples', 'demo-photos');
      const media = await conn.client.callTool({ name: 'add_media', arguments: { paths: readdirSync(photos).slice(0, 2).map((f) => join(photos, f)) } }, { timeout: 600_000 });
      const ids = [...text(media as never).matchAll(/(a[0-9a-f]{10}):/g)].map((m) => m[1]!);
      const created = await conn.client.callTool({ name: 'create_reel', arguments: { instruction: 'Rolka o szafkach.', title: 'Po instalacji', subject: 'Szafki', headline: 'Szafki na wymiar', callToAction: 'Napisz do nas', photos: ids, targetSeconds: 8, facebookDescription: 'x', instagramDescription: 'x' } }, { timeout: 600_000 });
      const reelId = (created as { structuredContent: { reelId: string } }).structuredContent.reelId;
      let s = '';
      for (let i = 0; i < 300 && !/is ready|could not/.test(s); i++) {
        s = text((await conn.client.callTool({ name: 'reel_status', arguments: { reelId } })) as never);
        await new Promise((r) => setTimeout(r, 2000));
      }
      expect(s).toContain('Quality check: passed');
      const p = await ffprobe(join(work, 'videos', 'po-instalacji', 'po-instalacji.mp4'));
      expect(p.streams.find((x) => x.codec_type === 'video')!.codec_name).toBe('h264');
      // No browser download happened: the bundled one was used.
      expect(existsSync(join(work, 'data', '.remotion'))).toBe(false);
    } finally {
      await conn.close();
    }
  });

  it('updates in place: one entry, files replaced, user data kept', () => {
    mkdirSync(join(work, 'LocalAppData', 'ClaudeReels', 'brands', 'firma'), { recursive: true });
    writeFileSync(join(work, 'LocalAppData', 'ClaudeReels', 'brands', 'firma', 'brand.json'), '{}');
    const r = setup(claude());
    expect(r.code, r.log.slice(-2000)).toBe(0);
    const a = JSON.parse(readFileSync(cfgA(), 'utf8')) as { mcpServers: Record<string, unknown> };
    expect(Object.keys(a.mcpServers).sort()).toEqual(['claude-reels', 'filesystem']);
    expect(existsSync(join(work, 'LocalAppData', 'ClaudeReels', 'brands', 'firma', 'brand.json'))).toBe(true);
  });

  it('uninstalls only its own files and entry, keeping user data', () => {
    const r = spawnSync(join(appDir(), 'unins000.exe'), ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'], { env: cleanEnv(claude()), timeout: 300_000 });
    expect(r.status).toBe(0);
    // The uninstaller finishes in a child process; wait for the app folder to disappear.
    for (let i = 0; i < 60 && existsSync(join(appDir(), 'app')); i++) spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep -Milliseconds 500']);
    expect(existsSync(join(appDir(), 'app'))).toBe(false);
    const a = JSON.parse(readFileSync(cfgA(), 'utf8')) as { globalShortcut: string; mcpServers: Record<string, unknown> };
    expect(a.mcpServers).toEqual({ filesystem: { command: 'npx', args: ['-y', 'x'] } });
    expect(a.globalShortcut).toBe('Alt+Space');
    expect(existsSync(join(work, 'LocalAppData', 'ClaudeReels', 'brands', 'firma', 'brand.json'))).toBe(true);
  });
});
