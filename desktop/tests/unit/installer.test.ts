import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addServerEntry, compareVersions, ConfigError, configFromLogs, detectClaude, removeServerEntry, run, serverEntry, SERVER_NAME } from '../../src/installer/configure.ts';
import { cleanup, tempDir } from '../helpers.ts';

let dir: string;
beforeEach(() => (dir = tempDir('claude-reels-cfg-')));
afterEach(() => cleanup(dir));

const read = (f: string) => JSON.parse(readFileSync(f, 'utf8')) as Record<string, unknown> & { mcpServers: Record<string, unknown> };

describe('Claude Desktop config editing', () => {
  const entry = () => serverEntry('C:\\Users\\Jan Kowalski\\AppData\\Local\\Programs\\ClaudeReels');

  it('creates the file when missing', () => {
    const f = join(dir, 'Claude', 'claude_desktop_config.json');
    expect(addServerEntry(f, entry()).changed).toBe(true);
    expect(read(f).mcpServers[SERVER_NAME]).toEqual(entry());
  });

  it('keeps every existing setting and other MCP servers, with a backup', () => {
    const f = join(dir, 'claude_desktop_config.json');
    const original = { globalShortcut: 'Ctrl+Space', preferences: { menuBarEnabled: true }, mcpServers: { filesystem: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', 'C:\\Users\\x'] } } };
    writeFileSync(f, '\uFEFF' + JSON.stringify(original));
    const r = addServerEntry(f, entry());
    expect(r.backup && existsSync(r.backup)).toBe(true);
    const doc = read(f);
    expect(doc.globalShortcut).toBe('Ctrl+Space');
    expect(doc.preferences).toEqual({ menuBarEnabled: true });
    expect(doc.mcpServers.filesystem).toEqual(original.mcpServers.filesystem);
    expect(doc.mcpServers[SERVER_NAME]).toEqual(entry());
  });

  it('is idempotent and updates an old entry (application updates)', () => {
    const f = join(dir, 'claude_desktop_config.json');
    addServerEntry(f, serverEntry('C:\\old'));
    expect(addServerEntry(f, entry()).changed).toBe(true);
    expect(addServerEntry(f, entry()).changed).toBe(false);
    expect(Object.keys(read(f).mcpServers)).toEqual([SERVER_NAME]);
  });

  it('never overwrites a damaged config file', () => {
    const f = join(dir, 'claude_desktop_config.json');
    writeFileSync(f, '{ "mcpServers": { broken');
    expect(() => addServerEntry(f, entry())).toThrow(ConfigError);
    expect(readFileSync(f, 'utf8')).toBe('{ "mcpServers": { broken');
    writeFileSync(f, '[1,2]');
    expect(() => addServerEntry(f, entry())).toThrow(/not a JSON object/);
  });

  it('removes only its own entry on uninstall', () => {
    const f = join(dir, 'claude_desktop_config.json');
    writeFileSync(f, JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'x' } } }));
    addServerEntry(f, entry());
    expect(removeServerEntry(f)).toBe(true);
    expect(read(f)).toEqual({ theme: 'dark', mcpServers: { other: { command: 'x' } } });
    expect(removeServerEntry(f)).toBe(false);
  });
});

describe('Claude Desktop detection helpers', () => {
  it('reads the config path Claude reports in its log (newest wins)', () => {
    const logs = join(dir, 'logs');
    mkdirSync(logs);
    writeFileSync(
      join(logs, 'main.log'),
      [
        '2026-10-13 22:21:00 [info] Reading claude_desktop_config.json from C:\\Users\\a\\AppData\\Roaming\\Claude\\claude_desktop_config.json',
        '2026-11-11 21:08:06 [info] Reading claude_desktop_config.json from C:\\Users\\a\\AppData\\Local\\Packages\\Claude_x\\LocalCache\\Roaming\\Claude\\claude_desktop_config.json',
        '2026-11-11 21:09:00 [info] something else',
      ].join('\n'),
    );
    expect(configFromLogs([logs, join(dir, 'missing')])).toBe('C:\\Users\\a\\AppData\\Local\\Packages\\Claude_x\\LocalCache\\Roaming\\Claude\\claude_desktop_config.json');
    expect(configFromLogs([join(dir, 'missing')])).toBeNull();
  });

  it('compares versions numerically', () => {
    expect(compareVersions('19.9903.1.0', '1.0.0.0')).toBeGreaterThan(0);
    expect(compareVersions('0.9.3', '1.0.0')).toBeLessThan(0);
    expect(compareVersions('1.0.0', '1.0')).toBe(0);
  });

  it('reports missing, outdated and supported installations', () => {
    expect(detectClaude({ CLAUDE_REELS_FAKE_CLAUDE: JSON.stringify({ installed: false }) }).installed).toBe(false);
    const old = detectClaude({ CLAUDE_REELS_FAKE_CLAUDE: JSON.stringify({ variant: 'exe', version: '0.7.1', configPaths: [] }) });
    expect(old.supported).toBe(false);
    const ok = detectClaude({ CLAUDE_REELS_FAKE_CLAUDE: JSON.stringify({ variant: 'msix', version: '19.9903.1.0', configPaths: [join(dir, 'c.json')] }) });
    expect(ok).toMatchObject({ installed: true, supported: true, variant: 'msix' });
  });
});

describe('install / uninstall commands (fake Claude in a temp folder)', () => {
  it('installs into every config location, records them and uninstalls cleanly', async () => {
    const a = join(dir, 'pkg', 'claude_desktop_config.json');
    const b = join(dir, 'roaming', 'claude_desktop_config.json');
    mkdirSync(join(dir, 'pkg'));
    writeFileSync(a, JSON.stringify({ mcpServers: { keep: { command: 'k' } } }));
    const env = { CLAUDE_REELS_FAKE_CLAUDE: JSON.stringify({ variant: 'msix', version: '19.0.0.0', configPaths: [a, b] }) };
    const app = join(dir, 'app');
    mkdirSync(app);
    const r = await run(['install', '--app', app], env);
    expect(r).toMatchObject({ ok: true, code: 'ok' });
    expect(read(a).mcpServers).toMatchObject({ keep: { command: 'k' }, [SERVER_NAME]: serverEntry(app) });
    expect(read(b).mcpServers[SERVER_NAME]).toEqual(serverEntry(app));
    expect(JSON.parse(readFileSync(join(app, 'integration.json'), 'utf8')).configPaths).toHaveLength(2);
    const u = await run(['uninstall', '--app', app], env);
    expect(u.removed).toHaveLength(2);
    expect(read(a).mcpServers).toEqual({ keep: { command: 'k' } });
  });

  it('refuses when Claude is missing, too old or blocked by policy', async () => {
    expect((await run(['install', '--app', dir], { CLAUDE_REELS_FAKE_CLAUDE: JSON.stringify({ installed: false }) })).code).toBe('claude-missing');
    expect((await run(['install', '--app', dir], { CLAUDE_REELS_FAKE_CLAUDE: JSON.stringify({ variant: 'exe', version: '0.5.0' }) })).code).toBe('claude-too-old');
    expect((await run(['detect'], { CLAUDE_REELS_FAKE_CLAUDE: JSON.stringify({ variant: 'exe', version: '2.0.0' }) })).code).toBe('ok');
  });

  it('reports a damaged config instead of overwriting it', async () => {
    const f = join(dir, 'claude_desktop_config.json');
    writeFileSync(f, 'not json');
    const r = await run(['install', '--app', dir], { CLAUDE_REELS_FAKE_CLAUDE: JSON.stringify({ variant: 'exe', version: '2.0.0', configPaths: [f] }) });
    expect(r).toMatchObject({ ok: false, code: 'invalid-json' });
    expect(readFileSync(f, 'utf8')).toBe('not json');
  });
});

describe('local servers stay on this computer (no firewall prompt)', () => {
  it('maps wildcard listen addresses to loopback', async () => {
    const { keepServersLocal, loopbackHost } = await import('../../src/deps/loopback.ts');
    expect(loopbackHost('::')).toBe('::1');
    expect(loopbackHost('0.0.0.0')).toBe('127.0.0.1');
    expect(loopbackHost('127.0.0.1')).toBe('127.0.0.1');
    keepServersLocal();
    const net = await import('node:net');
    for (const host of ['0.0.0.0', undefined]) {
      const server = net.createServer();
      await new Promise<void>((resolveListen) => server.listen({ port: 0, host }, () => resolveListen()));
      expect((server.address() as { address: string }).address).toBe('127.0.0.1');
      await new Promise<void>((r) => server.close(() => r()));
    }
    const s2 = net.createServer();
    await new Promise<void>((r) => s2.listen(0, () => r()));
    expect((s2.address() as { address: string }).address).toBe('127.0.0.1');
    await new Promise<void>((r) => s2.close(() => r()));
  });
});
