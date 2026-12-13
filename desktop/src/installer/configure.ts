/**
 * Installer helper, run by the Windows installer with the bundled Node.js runtime:
 *   node configure.js <detect|install|verify|restart|confirm|uninstall|stop-server> [--app <dir>] [--json]
 *
 * Integration follows the documented mechanism for local MCP servers in Claude Desktop: an entry in
 * the "mcpServers" object of claude_desktop_config.json, then a restart of Claude Desktop. Every other
 * setting in the file is preserved; a backup is written before the first change.
 */
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export const SERVER_NAME = 'claude-reels';
/** Oldest Claude Desktop versions known to support local MCP servers with MCP Apps views. */
export const MIN_EXE_VERSION = '1.0.0';
export const MIN_MSIX_VERSION = '1.0.0.0';

export interface ClaudeInstall {
  installed: boolean;
  variant: 'msix' | 'exe' | null;
  version: string | null;
  location: string | null;
  /** MSIX: package family name and app id (to launch it). */
  packageFamilyName: string | null;
  appId: string | null;
  executable: string | null;
  configPaths: string[];
  logDirs: string[];
  running: boolean;
  /** An administrator policy disables local MCP servers. */
  blockedByPolicy: boolean;
  supported: boolean;
}

type Env = NodeJS.ProcessEnv;

function ps(script: string): string {
  const enc = Buffer.from(`[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;${script}`, 'utf16le').toString('base64');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc], { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  return r.status === 0 ? r.stdout.trim() : '';
}

export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** The config file the running Claude reported reading most recently (authoritative when present). */
export function configFromLogs(logDirs: string[]): string | null {
  let best: { at: string; path: string } | null = null;
  for (const dir of logDirs) {
    const file = join(dir, 'main.log');
    if (!existsSync(file)) continue;
    const text = readFileSync(file, 'utf8').slice(-4_000_000);
    for (const m of text.matchAll(/^(\S+ \S+) \[info\] Reading claude_desktop_config\.json from (.+claude_desktop_config\.json)\s*$/gm)) {
      if (!best || m[1]! > best.at) best = { at: m[1]!, path: m[2]!.trim() };
    }
  }
  return best?.path ?? null;
}

function policyBlocksLocalMcp(): boolean {
  if (process.platform !== 'win32') return false;
  const r = spawnSync('reg.exe', ['query', 'HKLM\\SOFTWARE\\Policies\\Claude', '/v', 'isLocalDevMcpEnabled'], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 && /isLocalDevMcpEnabled\s+REG_DWORD\s+0x0\b/i.test(r.stdout);
}

/** Detects Claude Desktop (Microsoft Store/MSIX package or the classic EXE installer). */
export function detectClaude(env: Env = process.env): ClaudeInstall {
  const appData = env.APPDATA ?? join(env.USERPROFILE ?? '', 'AppData', 'Roaming');
  const localAppData = env.LOCALAPPDATA ?? join(env.USERPROFILE ?? '', 'AppData', 'Local');
  const none: ClaudeInstall = { installed: false, variant: null, version: null, location: null, packageFamilyName: null, appId: null, executable: null, configPaths: [], logDirs: [], running: false, blockedByPolicy: policyBlocksLocalMcp(), supported: false };
  let found: ClaudeInstall | null = null;

  // Test hook: a fake installation description (JSON), never set in normal use.
  if (env.CLAUDE_REELS_FAKE_CLAUDE) {
    const fake = JSON.parse(env.CLAUDE_REELS_FAKE_CLAUDE) as Partial<ClaudeInstall>;
    found = { ...none, ...fake, installed: fake.installed ?? true };
  } else if (process.platform === 'win32') {
    const json = ps('Get-AppxPackage -Name Claude | Select-Object -First 1 Name,Version,InstallLocation,PackageFamilyName | ConvertTo-Json -Compress');
    if (json) {
      const pkg = JSON.parse(json) as { Version: string; InstallLocation: string; PackageFamilyName: string };
      let appId = 'Claude';
      const manifest = join(pkg.InstallLocation, 'AppxManifest.xml');
      try {
        appId = /<Application[^>]+Id="([^"]+)"/.exec(readFileSync(manifest, 'utf8'))?.[1] ?? appId;
      } catch {
        // WindowsApps may not be readable; "Claude" is the default id
      }
      const pkgRoot = join(localAppData, 'Packages', pkg.PackageFamilyName, 'LocalCache');
      found = {
        ...none,
        installed: true,
        variant: 'msix',
        version: pkg.Version,
        location: pkg.InstallLocation,
        packageFamilyName: pkg.PackageFamilyName,
        appId,
        executable: null,
        configPaths: [join(pkgRoot, 'Roaming', 'Claude', 'claude_desktop_config.json'), join(appData, 'Claude', 'claude_desktop_config.json')],
        logDirs: [join(localAppData, 'Claude', 'logs'), join(pkgRoot, 'Local', 'Claude', 'logs'), join(appData, 'Claude', 'logs')],
      };
    } else {
      for (const root of [join(localAppData, 'AnthropicClaude'), join(localAppData, 'Programs', 'Claude'), join(localAppData, 'Programs', 'claude')]) {
        const exe = join(root, 'Claude.exe');
        if (!existsSync(exe)) continue;
        const versions = readdirSync(root).filter((d) => /^app-\d/.test(d)).map((d) => d.slice(4)).sort(compareVersions);
        found = { ...none, installed: true, variant: 'exe', version: versions.at(-1) ?? null, location: root, executable: exe, configPaths: [join(appData, 'Claude', 'claude_desktop_config.json')], logDirs: [join(localAppData, 'Claude', 'logs'), join(appData, 'Claude', 'logs')] };
        break;
      }
    }
  }
  if (!found) return none;
  // The file Claude itself reports reading goes first.
  const fromLog = configFromLogs(found.logDirs);
  const configPaths = [...new Set([...(fromLog ? [fromLog] : []), ...found.configPaths].map((p) => resolve(p)))];
  const running = env.CLAUDE_REELS_FAKE_CLAUDE ? Boolean(found.running) : process.platform === 'win32' ? /claude\.exe/i.test(spawnSync('tasklist.exe', ['/FI', 'IMAGENAME eq claude.exe', '/NH'], { encoding: 'utf8', windowsHide: true }).stdout ?? '') : false;
  const min = found.variant === 'msix' ? MIN_MSIX_VERSION : MIN_EXE_VERSION;
  const supported = found.version === null ? true : compareVersions(found.version, min) >= 0;
  return { ...found, configPaths, running, supported, blockedByPolicy: none.blockedByPolicy };
}

export interface ServerEntry {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

export function serverEntry(appDir: string): ServerEntry {
  return {
    command: join(appDir, 'runtime', 'node.exe'),
    args: [join(appDir, 'app', 'dist', 'server', 'index.js')],
    env: { CLAUDE_REELS_BROWSER: join(appDir, 'browser', 'chrome-headless-shell.exe') },
  };
}

export class ConfigError extends Error {
  readonly reason: 'invalid-json' | 'not-object' | 'write-failed';
  constructor(reason: ConfigError['reason'], message: string) {
    super(message);
    this.reason = reason;
  }
}

function readConfig(file: string): Record<string, unknown> {
  if (!existsSync(file)) return {};
  const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  if (raw.trim() === '') return {};
  let doc: unknown;
  try {
    doc = JSON.parse(raw);
  } catch (e) {
    // Never overwrite a file we cannot understand: the user's settings would be lost.
    throw new ConfigError('invalid-json', `${file}: ${(e as Error).message}`);
  }
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) throw new ConfigError('not-object', `${file} is not a JSON object`);
  return doc as Record<string, unknown>;
}

function writeAtomic(file: string, doc: Record<string, unknown>): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.claude-reels-tmp`;
  writeFileSync(tmp, JSON.stringify(doc, null, 2) + '\n', 'utf8');
  renameSync(tmp, file);
}

/** Adds or updates our entry; everything else in the file stays as it was. */
export function addServerEntry(file: string, entry: ServerEntry): { changed: boolean; backup: string | null } {
  const doc = readConfig(file);
  const servers = (typeof doc.mcpServers === 'object' && doc.mcpServers !== null && !Array.isArray(doc.mcpServers) ? doc.mcpServers : {}) as Record<string, unknown>;
  if (JSON.stringify(servers[SERVER_NAME]) === JSON.stringify(entry)) return { changed: false, backup: null };
  let backup: string | null = null;
  if (existsSync(file)) {
    backup = `${file}.before-claude-reels`;
    if (!existsSync(backup)) copyFileSync(file, backup);
  }
  writeAtomic(file, { ...doc, mcpServers: { ...servers, [SERVER_NAME]: entry } });
  return { changed: true, backup };
}

/** Removes only our entry (also when it points to another install location of Claude Reels). */
export function removeServerEntry(file: string): boolean {
  if (!existsSync(file)) return false;
  const doc = readConfig(file);
  const servers = doc.mcpServers as Record<string, unknown> | undefined;
  if (!servers || !(SERVER_NAME in servers)) return false;
  const { [SERVER_NAME]: _removed, ...rest } = servers;
  writeAtomic(file, { ...doc, mcpServers: rest });
  return true;
}

/** Starts the server like Claude does and checks that it answers with its tools. */
export async function verifyServer(entry: ServerEntry, timeoutMs = 60_000): Promise<{ ok: boolean; tools: string[]; error?: string }> {
  return new Promise((resolvePromise) => {
    const child = spawn(entry.command, entry.args, { env: { ...process.env, ...entry.env }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let buf = '';
    let done = false;
    const finish = (r: { ok: boolean; tools: string[]; error?: string }) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.kill();
      resolvePromise(r);
    };
    const timer = setTimeout(() => finish({ ok: false, tools: [], error: 'timeout' }), timeoutMs);
    child.on('error', (e) => finish({ ok: false, tools: [], error: e.message }));
    child.stdout.on('data', (d: Buffer) => {
      buf += d.toString('utf8');
      for (const line of buf.split('\n').slice(0, -1)) {
        try {
          const msg = JSON.parse(line) as { id?: number; result?: { tools?: Array<{ name: string }> } };
          if (msg.id === 1) {
            child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
            child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n');
          } else if (msg.id === 2) {
            const tools = msg.result?.tools?.map((t) => t.name) ?? [];
            finish({ ok: tools.includes('create_reel'), tools });
          }
        } catch {
          // partial line
        }
      }
      buf = buf.slice(buf.lastIndexOf('\n') + 1);
    });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-reels-installer', version: '1' } } }) + '\n');
  });
}

/** Closes Claude Desktop politely, then starts it again. */
export function restartClaude(c: ClaudeInstall): boolean {
  if (process.platform !== 'win32' || !c.installed) return false;
  spawnSync('taskkill.exe', ['/IM', 'claude.exe'], { windowsHide: true });
  for (let i = 0; i < 20; i++) {
    if (!/claude\.exe/i.test(spawnSync('tasklist.exe', ['/FI', 'IMAGENAME eq claude.exe', '/NH'], { encoding: 'utf8', windowsHide: true }).stdout ?? '')) break;
    spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep -Milliseconds 500'], { windowsHide: true });
    if (i === 14) spawnSync('taskkill.exe', ['/F', '/IM', 'claude.exe'], { windowsHide: true });
  }
  return launchClaude(c);
}

export function launchClaude(c: ClaudeInstall): boolean {
  if (process.platform !== 'win32' || !c.installed) return false;
  const target = c.variant === 'msix' && c.packageFamilyName ? `shell:AppsFolder\\${c.packageFamilyName}!${c.appId ?? 'Claude'}` : c.executable;
  if (!target) return false;
  const child = spawn('explorer.exe', [target], { detached: true, stdio: 'ignore', windowsHide: false });
  child.unref();
  return true;
}

/** After a restart: did Claude start our server? (Claude writes mcp-server-<name>.log.) */
export async function confirmLoaded(c: ClaudeInstall, since: number, timeoutMs = 90_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const dir of c.logDirs) {
      const f = join(dir, `mcp-server-${SERVER_NAME}.log`);
      if (existsSync(f) && statSync(f).mtimeMs >= since) return true;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

/** Stops servers started from this installation (so files can be replaced during updates). */
export function stopServer(appDir: string): void {
  if (process.platform !== 'win32') return;
  const node = join(appDir, 'runtime', 'node.exe').replace(/'/g, "''");
  ps(`Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq '${node}' } | Stop-Process -Force -ErrorAction SilentlyContinue`);
}

interface Result {
  ok: boolean;
  code: string;
  [k: string]: unknown;
}

export async function run(argv: string[], env: Env = process.env): Promise<Result> {
  const cmd = argv[0] ?? 'detect';
  const appIdx = argv.indexOf('--app');
  const appDir = appIdx > -1 ? resolve(argv[appIdx + 1]!) : resolve(dirname(process.argv[1] ?? '.'), '..', '..', '..');
  const claude = detectClaude(env);
  const recordFile = join(appDir, 'integration.json');
  switch (cmd) {
    case 'detect':
      return { ok: claude.installed && claude.supported && !claude.blockedByPolicy, code: !claude.installed ? 'claude-missing' : claude.blockedByPolicy ? 'policy' : claude.supported ? 'ok' : 'claude-too-old', claude };
    case 'install': {
      if (!claude.installed) return { ok: false, code: 'claude-missing' };
      if (claude.blockedByPolicy) return { ok: false, code: 'policy' };
      if (!claude.supported) return { ok: false, code: 'claude-too-old', version: claude.version };
      const entry = serverEntry(appDir);
      const written: string[] = [];
      try {
        for (const file of claude.configPaths) {
          addServerEntry(file, entry);
          written.push(file);
        }
      } catch (e) {
        return { ok: false, code: e instanceof ConfigError ? e.reason : 'write-failed', message: (e as Error).message, written };
      }
      // During setup this runs before the application files are copied: create the folder first.
      mkdirSync(appDir, { recursive: true });
      writeFileSync(recordFile, JSON.stringify({ configPaths: written, installedAt: new Date().toISOString() }, null, 2));
      return { ok: true, code: 'ok', configPaths: written };
    }
    case 'verify': {
      const r = await verifyServer(serverEntry(appDir));
      const inConfig = claude.configPaths.filter((f) => existsSync(f) && SERVER_NAME in ((readConfig(f).mcpServers as Record<string, unknown>) ?? {}));
      return { ok: r.ok && inConfig.length > 0, code: r.ok ? (inConfig.length ? 'ok' : 'not-in-config') : 'server-failed', tools: r.tools, error: r.error, configPaths: inConfig };
    }
    case 'restart': {
      const since = Date.now();
      const ok = claude.running ? restartClaude(claude) : launchClaude(claude);
      if (!ok) return { ok: false, code: 'launch-failed' };
      const loaded = argv.includes('--confirm') ? await confirmLoaded(claude, since) : null;
      return { ok: true, code: 'ok', loaded };
    }
    case 'uninstall': {
      const recorded = existsSync(recordFile) ? ((JSON.parse(readFileSync(recordFile, 'utf8')) as { configPaths?: string[] }).configPaths ?? []) : [];
      const removed: string[] = [];
      for (const file of new Set([...recorded, ...claude.configPaths])) {
        try {
          if (removeServerEntry(file)) removed.push(file);
        } catch {
          // leave files we cannot parse untouched
        }
      }
      stopServer(appDir);
      return { ok: true, code: 'ok', removed };
    }
    case 'stop-server':
      stopServer(appDir);
      return { ok: true, code: 'ok' };
    default:
      return { ok: false, code: 'unknown-command' };
  }
}

const isMain = process.argv[1] && /configure\.(m?js|ts)$/.test(process.argv[1]);
if (isMain) {
  const result = await run(process.argv.slice(2)).catch((e: unknown) => ({ ok: false, code: 'error', message: (e as Error).message }));
  const outIdx = process.argv.indexOf('--out');
  const text = JSON.stringify(result, null, 2);
  if (outIdx > -1) writeFileSync(process.argv[outIdx + 1]!, text, 'utf8');
  process.stdout.write(text + '\n');
  process.exitCode = result.ok ? 0 : 1;
}
