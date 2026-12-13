import { keepServersLocal } from '../deps/loopback.ts';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { closeSharedBrowser, enterDataDir } from '../deps/browser.ts';
import { log } from '../deps/logger.ts';
import { createServer } from './server.ts';

// Entry point started by Claude Desktop. stdout belongs to the MCP protocol: never print to it.
// No network listeners outside this computer (avoids Windows Firewall prompts).
keepServersLocal();
enterDataDir();
process.on('uncaughtException', (e) => log('error', 'uncaught exception', e));
process.on('unhandledRejection', (e) => log('error', 'unhandled rejection', e));
const handle = serveStdio(() => createServer());
log('info', `claude-reels started (node ${process.version}, ${process.platform}-${process.arch})`);

// When Claude Desktop closes the connection, stop helper browsers so nothing keeps running.
let stopping = false;
async function shutdown(reason: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log('info', `shutting down (${reason})`);
  await Promise.race([closeSharedBrowser(), new Promise((r) => setTimeout(r, 3000))]);
  await handle.close().catch(() => undefined);
  process.exit(0);
}
process.stdin.on('end', () => void shutdown('stdin closed'));
process.stdin.on('close', () => void shutdown('stdin closed'));
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(sig, () => void shutdown(sig));
