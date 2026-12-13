import { appendFileSync, existsSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { subdir } from './paths.ts';

/**
 * Technical log for troubleshooting. Never shown to the user; stdout is reserved for MCP,
 * so nothing is printed there.
 */
const MAX_BYTES = 5 * 1024 * 1024;

function logFile(): string {
  const file = join(subdir('logs'), 'claude-reels.log');
  if (existsSync(file) && statSync(file).size > MAX_BYTES) {
    try {
      renameSync(file, `${file}.1`);
    } catch {
      // rotation is best effort
    }
  }
  return file;
}

export function log(level: 'info' | 'warn' | 'error', message: string, details?: unknown): void {
  const line = `${new Date().toISOString()} [${level}] ${message}${details === undefined ? '' : ` ${safeStringify(details)}`}\n`;
  try {
    appendFileSync(logFile(), line, 'utf8');
  } catch {
    // logging must never break the user flow
  }
  if (process.env.CLAUDE_REELS_DEBUG) process.stderr.write(line);
}

function safeStringify(v: unknown): string {
  if (v instanceof Error) return `${v.message}\n${v.stack ?? ''}`;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

export function logPath(): string {
  return join(subdir('logs'), 'claude-reels.log');
}
