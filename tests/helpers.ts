import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PLUGIN = join(REPO, 'plugins', 'reels');
export const LAUNCHER = join(PLUGIN, 'scripts', 'reels.mjs');

export function tempDir(prefix = 'reels-test-'): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function cleanup(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

export function readJson<T = unknown>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

export function writeJson(file: string, data: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

export function copyExampleProject(target: string): string {
  cpSync(join(REPO, 'examples', 'demo-configurator-reel', 'project.json'), join(target, 'project.json'));
  return target;
}

/** Writes a 16-bit stereo PCM WAV with a sine tone (no external tools). */
export function writeSineWav(file: string, seconds: number, freq = 440, amplitude = 0.3, sampleRate = 48_000): void {
  const n = Math.round(seconds * sampleRate);
  const data = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-32768, Math.min(32767, Math.round(Math.sin((2 * Math.PI * freq * i) / sampleRate) * amplitude * 32767)));
    data.writeInt16LE(v, i * 4);
    data.writeInt16LE(v, i * 4 + 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'latin1');
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8, 'latin1');
  h.write('fmt ', 12, 'latin1');
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(sampleRate, 24);
  h.writeUInt32LE(sampleRate * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36, 'latin1');
  h.writeUInt32LE(data.length, 40);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.concat([h, data]));
}

/** Minimal valid project document. */
export function minimalProject(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    id: 'test-project',
    language: 'en',
    brandProfile: 'demo-studio',
    scenes: [
      { id: 'hook', type: 'hook', duration: 3, props: { text: 'Hello there' }, transition: { type: 'fade', duration: 0.5 } },
      { id: 'cta', type: 'cta', duration: 3, props: { text: 'Try it now', button: 'Open' } },
    ],
    ...overrides,
  };
}
