import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { ReelsError } from './report.ts';
import { localCopyOf } from '../deps/runtime-copy.ts';

export interface Binary {
  path: string;
  source: 'env' | 'system' | 'remotion';
  version: string | null;
  /** Extra environment needed to run it (shared libraries of the bundled build). */
  env: NodeJS.ProcessEnv;
}

const COMPOSITOR_PACKAGES: Record<string, string[]> = {
  'win32-x64': ['@remotion/compositor-win32-x64-msvc'],
  'linux-x64': ['@remotion/compositor-linux-x64-gnu', '@remotion/compositor-linux-x64-musl'],
  'linux-arm64': ['@remotion/compositor-linux-arm64-gnu', '@remotion/compositor-linux-arm64-musl'],
  'darwin-x64': ['@remotion/compositor-darwin-x64'],
  'darwin-arm64': ['@remotion/compositor-darwin-arm64'],
};

/** Directory of Remotion's bundled FFmpeg build, if installed. */
export function remotionBinariesDir(): string | null {
  const req = createRequire(import.meta.url);
  for (const pkg of COMPOSITOR_PACKAGES[`${process.platform}-${process.arch}`] ?? []) {
    try {
      const dir = dirname(req.resolve(`${pkg}/package.json`));
      // Run from a copy outside the extension folder (see deps/runtime-copy.ts).
      return localCopyOf('compositor', dir, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
    } catch {
      // try next candidate
    }
  }
  return null;
}

function versionOf(path: string, env: NodeJS.ProcessEnv): string | null {
  const r = spawnSync(path, ['-version'], { encoding: 'utf8', env, windowsHide: true, timeout: 15_000 });
  if (r.status !== 0 || !r.stdout) return null;
  const m = /version\s+(\S+)/.exec(r.stdout);
  return m?.[1] ?? 'unknown';
}

const cache = new Map<string, Binary | null>();

/** Finds ffmpeg/ffprobe: $REELS_FFMPEG/$REELS_FFPROBE, then PATH, then Remotion's bundled build. */
export function findBinary(name: 'ffmpeg' | 'ffprobe', env: NodeJS.ProcessEnv = process.env): Binary | null {
  const key = `${name}:${env.REELS_FFMPEG ?? ''}:${env.REELS_FFPROBE ?? ''}:${env.REELS_PREFER_BUNDLED_FFMPEG ?? ''}`;
  if (cache.has(key)) return cache.get(key)!;
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  const candidates: Array<Omit<Binary, 'version'>> = [];
  const override = name === 'ffmpeg' ? env.REELS_FFMPEG : env.REELS_FFPROBE;
  if (override) candidates.push({ path: override, source: 'env', env: process.env });
  const bundledDir = remotionBinariesDir();
  const bundled = bundledDir && existsSync(join(bundledDir, exe))
    ? {
        path: join(bundledDir, exe),
        source: 'remotion' as const,
        env: {
          ...process.env,
          LD_LIBRARY_PATH: [bundledDir, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':'),
          DYLD_LIBRARY_PATH: [bundledDir, process.env.DYLD_LIBRARY_PATH].filter(Boolean).join(':'),
        },
      }
    : null;
  if (bundled && env.REELS_PREFER_BUNDLED_FFMPEG === '1') candidates.push(bundled);
  candidates.push({ path: name, source: 'system', env: process.env });
  if (bundled && env.REELS_PREFER_BUNDLED_FFMPEG !== '1') candidates.push(bundled);
  for (const c of candidates) {
    const version = versionOf(c.path, c.env);
    if (version) {
      const found = { ...c, version };
      cache.set(key, found);
      return found;
    }
  }
  cache.set(key, null);
  return null;
}

export function requireBinary(name: 'ffmpeg' | 'ffprobe'): Binary {
  const b = findBinary(name);
  if (!b) {
    throw new ReelsError(
      'deps.ffmpeg-missing',
      `${name} was not found.`,
      'Run "reels setup" to install the engine (it ships FFmpeg via Remotion), install FFmpeg on PATH, or set REELS_FFMPEG / REELS_FFPROBE.',
    );
  }
  return b;
}

export interface RunResult {
  code: number;
  stdout: Buffer;
  stderr: string;
}

export function runBinary(bin: Binary, args: string[], opts: { timeoutMs?: number; input?: Buffer } = {}): Promise<RunResult> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(bin.path, args, { env: bin.env, windowsHide: true });
    const out: Buffer[] = [];
    let err = '';
    const timer = opts.timeoutMs
      ? setTimeout(() => {
          child.kill('SIGKILL');
          reject(new ReelsError('ffmpeg.timeout', `${bin.path} ${args.join(' ')} timed out after ${opts.timeoutMs} ms`));
        }, opts.timeoutMs)
      : null;
    child.stdout.on('data', (d: Buffer) => out.push(d));
    child.stderr.on('data', (d: Buffer) => {
      err += d.toString('utf8');
      if (err.length > 2_000_000) err = err.slice(-1_000_000);
    });
    child.on('error', (e) => {
      if (timer) clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      resolvePromise({ code: code ?? -1, stdout: Buffer.concat(out), stderr: err });
    });
    if (opts.input) child.stdin.end(opts.input);
    else child.stdin.end();
  });
}

export async function ffmpeg(args: string[], timeoutMs = 600_000): Promise<RunResult> {
  const r = await runBinary(requireBinary('ffmpeg'), ['-hide_banner', '-nostdin', ...args], { timeoutMs });
  if (r.code !== 0) {
    throw new ReelsError('ffmpeg.failed', `ffmpeg failed (exit ${r.code}): ${r.stderr.trim().split('\n').slice(-6).join('\n')}`);
  }
  return r;
}

export interface ProbeStream {
  index: number;
  codec_type: 'video' | 'audio' | 'subtitle' | 'data';
  codec_name?: string;
  profile?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  nb_frames?: string;
  duration?: string;
  sample_rate?: string;
  channels?: number;
  bit_rate?: string;
  sample_aspect_ratio?: string;
  display_aspect_ratio?: string;
  tags?: Record<string, string>;
  side_data_list?: Array<Record<string, unknown>>;
}

export interface ProbeResult {
  streams: ProbeStream[];
  format: { filename: string; format_name: string; duration?: string; size?: string; bit_rate?: string; tags?: Record<string, string> };
}

export async function ffprobe(file: string): Promise<ProbeResult> {
  if (!existsSync(file)) throw new ReelsError('media.missing', `File not found: ${file}`);
  const r = await runBinary(requireBinary('ffprobe'), ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], { timeoutMs: 60_000 });
  if (r.code !== 0) throw new ReelsError('media.invalid', `ffprobe could not read ${file}: ${r.stderr.trim()}`);
  try {
    return JSON.parse(r.stdout.toString('utf8')) as ProbeResult;
  } catch {
    throw new ReelsError('media.invalid', `ffprobe returned unreadable output for ${file}`);
  }
}

export function parseRate(rate: string | undefined): number | null {
  if (!rate) return null;
  const [n, d] = rate.split('/').map(Number);
  if (!n || !Number.isFinite(n)) return null;
  if (d === undefined) return n;
  if (!d) return null;
  return n / d;
}
