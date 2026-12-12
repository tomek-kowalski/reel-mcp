#!/usr/bin/env node
// reels launcher. Plain JavaScript with no dependencies, so it runs straight from the plugin
// folder before anything is installed.
//
// The installed plugin folder is read-only (Claude Code copies it into its cache and replaces
// it on update). Therefore the engine is copied into a writable data directory and its npm
// dependencies are installed there, keyed by a content hash so updates reinstall once and
// unchanged versions never reinstall.
//
//   node reels.mjs [--data-dir <dir>] <command> [...args]
//   node reels.mjs setup [--with-browsers] [--force]
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENGINE_ITEMS = ['core', 'renderer', 'recorder', 'schemas', 'config', 'brands', 'templates', 'scripts', 'package.json', 'package-lock.json', 'remotion.config.ts', 'tsconfig.json'];
const MIN_NODE = [22, 18, 0];

function fail(message, hint) {
  process.stderr.write(`Error: ${message}\n${hint ? `Hint: ${hint}\n` : ''}`);
  process.exit(2);
}

function log(msg) {
  process.stderr.write(`[reels] ${msg}\n`);
}

function nodeOk() {
  const v = process.versions.node.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (v[i] > MIN_NODE[i]) return true;
    if (v[i] < MIN_NODE[i]) return false;
  }
  return true;
}

function parseGlobal(argv) {
  const args = [];
  let dataDir = process.env.REELS_DATA_DIR || process.env.CLAUDE_PLUGIN_DATA || join(process.env.REELS_HOME || join(homedir(), '.reels'), 'engine');
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--data-dir') dataDir = argv[++i];
    else if (argv[i].startsWith('--data-dir=')) dataDir = argv[i].slice('--data-dir='.length);
    else args.push(argv[i]);
  }
  // An unexpanded ${CLAUDE_PLUGIN_DATA} placeholder means the variable was not available.
  if (!dataDir || dataDir.includes('${')) dataDir = join(process.env.REELS_HOME || join(homedir(), '.reels'), 'engine');
  return { args, dataDir: resolve(dataDir) };
}

function hashFiles(root, items) {
  const h = createHash('sha256');
  const walk = (p, rel) => {
    if (!existsSync(p)) return;
    const st = statSync(p);
    if (st.isDirectory()) {
      if (rel.endsWith('node_modules') || rel.endsWith('.cache')) return;
      for (const e of readdirSync(p).sort()) walk(join(p, e), `${rel}/${e}`);
    } else {
      h.update(rel);
      h.update(readFileSync(p));
    }
  };
  for (const item of items) walk(join(root, item), item);
  return h.digest('hex').slice(0, 16);
}

function runNpm(args, cwd) {
  // npm is a .cmd shim on Windows and needs a shell; args are constants defined in this file.
  const win = process.platform === 'win32';
  const r = spawnSync(win ? ['npm', ...args].join(' ') : 'npm', win ? [] : args, { cwd, stdio: ['ignore', 'inherit', 'inherit'], shell: win, env: { ...process.env, npm_config_update_notifier: 'false', npm_config_fund: 'false', npm_config_audit: 'false' } });
  if (r.error) fail(`npm could not be started: ${r.error.message}`, 'Install Node.js (it includes npm) and make sure npm is on PATH.');
  return r.status === 0;
}

function linkDir(target, link) {
  rmSync(link, { recursive: true, force: true });
  // Junctions need no admin rights on Windows; symlinks elsewhere.
  symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
}

/** Returns the engine directory that has node_modules, installing if needed. */
function ensureEngine(dataDir, { force = false, quiet = false } = {}) {
  // Development checkout with dependencies installed: run in place.
  if (!force && existsSync(join(PLUGIN_ROOT, 'node_modules', 'remotion')) && !process.env.REELS_FORCE_COPY) return PLUGIN_ROOT;

  if (!existsSync(join(PLUGIN_ROOT, 'package-lock.json'))) fail('package-lock.json is missing from the plugin', 'Reinstall the plugin.');
  const lockHash = hashFiles(PLUGIN_ROOT, ['package.json', 'package-lock.json']);
  const srcHash = hashFiles(PLUGIN_ROOT, ENGINE_ITEMS);
  const depsDir = join(dataDir, 'deps', lockHash);
  const engineDir = join(dataDir, 'engines', srcHash);
  const marker = join(depsDir, '.installed');

  if (force) rmSync(depsDir, { recursive: true, force: true });
  if (!existsSync(marker)) {
    log(`Installing engine dependencies into ${depsDir} (first run or plugin update; takes a few minutes)…`);
    const tmp = `${depsDir}.tmp-${process.pid}`;
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp, { recursive: true });
    cpSync(join(PLUGIN_ROOT, 'package.json'), join(tmp, 'package.json'));
    cpSync(join(PLUGIN_ROOT, 'package-lock.json'), join(tmp, 'package-lock.json'));
    if (!runNpm(['ci', '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error'], tmp)) {
      rmSync(tmp, { recursive: true, force: true });
      fail('npm ci failed', 'Check your network connection and npm configuration (proxy, registry), then run "reels setup" again.');
    }
    writeFileSync(join(tmp, '.installed'), new Date().toISOString());
    rmSync(depsDir, { recursive: true, force: true });
    mkdirSync(dirname(depsDir), { recursive: true });
    renameSync(tmp, depsDir);
  } else if (!quiet) {
    // already installed
  }

  if (!existsSync(join(engineDir, '.ready'))) {
    const tmp = `${engineDir}.tmp-${process.pid}`;
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp, { recursive: true });
    for (const item of ENGINE_ITEMS) {
      const src = join(PLUGIN_ROOT, item);
      if (existsSync(src)) cpSync(src, join(tmp, item), { recursive: true, filter: (s) => !/[\\/](node_modules|\.cache)([\\/]|$)/.test(s) });
    }
    linkDir(join(depsDir, 'node_modules'), join(tmp, 'node_modules'));
    writeFileSync(join(tmp, '.ready'), JSON.stringify({ from: PLUGIN_ROOT, lockHash, srcHash, at: new Date().toISOString() }));
    rmSync(engineDir, { recursive: true, force: true });
    mkdirSync(dirname(engineDir), { recursive: true });
    renameSync(tmp, engineDir);
    pruneOld(join(dataDir, 'engines'), srcHash);
    pruneOld(join(dataDir, 'deps'), lockHash);
  }
  return engineDir;
}

/** Keeps the current and one previous version so a running session is never broken. */
function pruneOld(dir, keep) {
  if (!existsSync(dir)) return;
  const entries = readdirSync(dir)
    .filter((e) => e !== keep && !e.includes('.tmp-'))
    .map((e) => ({ e, t: statSync(join(dir, e)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  for (const { e } of entries.slice(1)) rmSync(join(dir, e), { recursive: true, force: true });
}

function runEngine(engineDir, args, dataDir) {
  const r = spawnSync(process.execPath, [join(engineDir, 'core', 'src', 'bin.ts'), ...args], {
    stdio: 'inherit',
    env: { ...process.env, REELS_DATA_DIR: dataDir, REELS_CWD: process.cwd() },
  });
  if (r.error) fail(r.error.message);
  return r.status ?? 1;
}

function setup(engineDir, args, dataDir) {
  log('Checking Chrome Headless Shell for rendering…');
  const ensure = spawnSync(process.execPath, ['-e', "import('@remotion/renderer').then(r=>r.ensureBrowser()).then(s=>console.error('[reels] Rendering browser:', s.type)).catch(e=>{console.error(e.message);process.exit(1)})"], { cwd: engineDir, stdio: 'inherit' });
  if (ensure.status !== 0) fail('Could not prepare the rendering browser', 'Check network access to storage.googleapis.com, or set a Chrome executable via REMOTION_BROWSER_EXECUTABLE.');
  if (args.includes('--with-browsers')) {
    log('Installing Playwright Chromium for website recording…');
    const cliPath = join(engineDir, 'node_modules', 'playwright', 'cli.js');
    const r = spawnSync(process.execPath, [cliPath, 'install', 'chromium'], { cwd: engineDir, stdio: 'inherit' });
    if (r.status !== 0) fail('Playwright browser installation failed', 'Alternatively set "channel": "chrome" or "msedge" in the recording config to use an installed browser.');
  } else {
    log('Skipping Playwright Chromium (pass --with-browsers to install it for recordings, or use an installed Chrome/Edge via "channel").');
  }
  return runEngine(engineDir, ['doctor'], dataDir);
}

const { args, dataDir } = parseGlobal(process.argv.slice(2));
if (!nodeOk()) fail(`Node.js ${MIN_NODE.join('.')}+ is required, found ${process.version}`, 'Install the current LTS from https://nodejs.org');
mkdirSync(dataDir, { recursive: true });
const command = args[0] ?? 'help';
if (command === 'setup') {
  const engineDir = ensureEngine(dataDir, { force: args.includes('--force') });
  process.exit(setup(engineDir, args, dataDir));
} else if (command === 'where') {
  process.stdout.write(`${JSON.stringify({ pluginRoot: PLUGIN_ROOT, dataDir }, null, 2)}\n`);
} else {
  const engineDir = ensureEngine(dataDir, { quiet: true });
  process.exit(runEngine(engineDir, args, dataDir));
}
