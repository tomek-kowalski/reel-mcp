// Executables shipped inside the Claude Desktop extension folder (.mcpb) are run from a copy in the
// application's data folder. A running program locks its files on Windows; if Chrome or FFmpeg ran
// from the extension folder, Claude Desktop could not replace or remove the extension while they
// run (seen in real use: an update left a folder with only the locked browser files, so the
// extension no longer started). Enabled by CLAUDE_REELS_RUN_FROM_DATA=1 (set in the .mcpb manifest).
import { cpSync, existsSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { log } from './logger.ts';
import { subdir } from './paths.ts';

const copies = new Map<string, string>();

export function runFromDataEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.CLAUDE_REELS_RUN_FROM_DATA === '1';
}

/**
 * Returns a folder with the same files as `sourceDir`, outside the extension folder. The copy is
 * made once per shipped version (identified by the main executable's size and date) and reused;
 * copies of other versions are removed. On any problem the original folder is used.
 */
export function localCopyOf(kind: 'browser' | 'compositor', sourceDir: string, mainFile: string, env: NodeJS.ProcessEnv = process.env): string {
  if (!runFromDataEnabled(env)) return sourceDir;
  const cached = copies.get(sourceDir);
  if (cached) return cached;
  try {
    const main = statSync(join(sourceDir, mainFile));
    const key = `${kind}-${main.size}-${Math.round(main.mtimeMs)}`;
    const root = subdir('runtime');
    const target = join(root, key);
    if (!existsSync(join(target, '.complete'))) {
      rmSync(target, { recursive: true, force: true }); // an incomplete earlier attempt
      const tmp = join(root, `${key}.${process.pid}.tmp`);
      rmSync(tmp, { recursive: true, force: true });
      cpSync(sourceDir, tmp, { recursive: true });
      writeFileSync(join(tmp, '.complete'), new Date().toISOString());
      try {
        renameSync(tmp, target);
      } catch (e) {
        // Another server process finished the same copy first.
        rmSync(tmp, { recursive: true, force: true });
        if (!existsSync(join(target, '.complete'))) throw e;
      }
      log('info', `${kind} copied to the data folder`, { target });
    }
    // Remove copies of earlier versions (ignored while another process still uses them).
    for (const name of readdirSync(root)) {
      if (name.startsWith(`${kind}-`) && name !== key && !name.endsWith('.tmp')) {
        try {
          rmSync(join(root, name), { recursive: true, force: true });
        } catch {
          // in use; removed next time
        }
      }
    }
    copies.set(sourceDir, target);
    return target;
  } catch (e) {
    log('warn', `${kind} could not be copied to the data folder; running from the extension folder`, e);
    copies.set(sourceDir, sourceDir);
    return sourceDir;
  }
}

/** The executable inside a (possibly copied) folder. */
export function localExecutable(kind: 'browser' | 'compositor', file: string): string {
  return join(localCopyOf(kind, dirname(file), basename(file)), basename(file));
}
