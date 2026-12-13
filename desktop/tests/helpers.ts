import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { encodePng } from '../src/validation/png.ts';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SERVER = join(ROOT, 'dist', 'server', 'index.js');

export function tempDir(prefix = 'claude-reels-test-'): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function cleanup(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}

export interface Connected {
  client: Client;
  close: () => Promise<void>;
}

/** Starts the built extension server over stdio, exactly like Claude Desktop does. */
export async function connect(env: Record<string, string>, serverFile = SERVER, opts: { inherit?: boolean; nodeBinary?: string } = {}): Promise<Connected> {
  const base = opts.inherit === false ? {} : (process.env as Record<string, string>);
  const transport = new StdioClientTransport({ command: opts.nodeBinary ?? process.execPath, args: [serverFile], env: { ...base, ...env }, stderr: 'pipe' });
  const client = new Client({ name: 'claude-reels-test', version: '1.0.0' }, { capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } } as never });
  await client.connect(transport);
  return { client, close: () => client.close() };
}

/** Writes a PNG "photo": gradient with a shape, so frames are not flat. */
export function writePhoto(file: string, w: number, h: number, hue: number): void {
  const data = new Uint8Array(w * h * 4);
  const rgb = (hh: number, s: number, l: number): [number, number, number] => {
    const a = s * Math.min(l, 1 - l);
    const f = (n: number) => {
      const k = (n + hh / 30) % 12;
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return [f(0), f(8), f(4)];
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inShape = (x - w * 0.5) ** 2 / (w * 0.28) ** 2 + (y - h * 0.55) ** 2 / (h * 0.22) ** 2 < 1;
      const [r, g, b] = inShape ? rgb((hue + 180) % 360, 0.55, 0.55) : rgb(hue, 0.45, 0.25 + 0.4 * (y / h));
      data.set([r, g, b, 255], (y * w + x) * 4);
    }
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, encodePng({ width: w, height: h, data }));
}

export function text(result: { content?: Array<{ type: string; text?: string }> }): string {
  return (result.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
}
