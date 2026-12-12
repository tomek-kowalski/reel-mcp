import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CDPSession, Page } from 'playwright';
import { ffmpeg } from '../../core/src/ffmpeg.ts';
import { toPosix } from '../../core/src/paths.ts';

export interface ScreencastFrame {
  file: string;
  /** Wall-clock time in ms (Date.now() scale). */
  at: number;
}

/**
 * Captures the page with the Chrome DevTools screencast as high-quality JPEG frames (Playwright's
 * recordVideo encodes VP8 at a low bitrate). In headless Chrome frames have the viewport's CSS-pixel
 * size; use a larger viewport for sharper footage. Chrome sends a frame whenever the page repaints; static
 * periods produce no frames and are filled by holding the previous frame when encoding.
 */
export class Screencast {
  private session: CDPSession | null = null;
  private readonly frames: ScreencastFrame[] = [];
  private readonly dir: string;
  private readonly page: Page;
  private counter = 0;
  private pending: Promise<void> = Promise.resolve();

  constructor(page: Page, dir: string) {
    this.page = page;
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
  }

  async start(maxWidth: number, maxHeight: number, quality = 92): Promise<void> {
    this.session = await this.page.context().newCDPSession(this.page);
    this.session.on('Page.screencastFrame', (ev: { data: string; sessionId: number; metadata: { timestamp?: number } }) => {
      const at = ev.metadata.timestamp ? ev.metadata.timestamp * 1000 : Date.now();
      const file = join(this.dir, `f${String(this.counter++).padStart(6, '0')}.jpg`);
      writeFileSync(file, Buffer.from(ev.data, 'base64'));
      this.frames.push({ file, at });
      this.pending = this.pending.then(() => this.session?.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).then(() => undefined).catch(() => undefined));
    });
    await this.session.send('Page.startScreencast', { format: 'jpeg', quality, maxWidth, maxHeight, everyNthFrame: 1 });
  }

  /** Forces a repaint so a frame exists for the current moment (screencast only sends changes). */
  async touch(): Promise<void> {
    await this.page.evaluate(() => new Promise<void>((res) => requestAnimationFrame(() => res())));
  }

  async stop(): Promise<ScreencastFrame[]> {
    if (this.session) {
      await this.session.send('Page.stopScreencast').catch(() => undefined);
      await this.pending;
      await this.session.detach().catch(() => undefined);
      this.session = null;
    }
    return [...this.frames].sort((a, b) => a.at - b.at);
  }
}

/**
 * Encodes frames between `fromMs` and `toMs` into a constant-frame-rate H.264 MP4. Each frame is
 * held until the next one (concat demuxer durations), so timing matches the real interaction.
 */
export async function encodeFrames(frames: ScreencastFrame[], fromMs: number, toMs: number, out: string, fps: number, workDir: string): Promise<void> {
  if (frames.length === 0) throw new Error('The screencast produced no frames');
  // Start with the last frame captured before `fromMs` so the first moment is not empty.
  const firstIdx = Math.max(0, frames.findIndex((f) => f.at > fromMs) - 1);
  const used = frames.slice(firstIdx === -1 ? 0 : firstIdx).filter((f) => f.at <= toMs);
  if (used.length === 0) used.push(frames[frames.length - 1]!);
  const lines: string[] = ['ffconcat version 1.0'];
  used.forEach((f, i) => {
    const start = Math.max(fromMs, f.at);
    const end = i + 1 < used.length ? Math.max(fromMs, used[i + 1]!.at) : toMs;
    const d = Math.max(0, (end - start) / 1000);
    if (d <= 0 && i + 1 < used.length) return;
    lines.push(`file '${toPosix(f.file).replace(/'/g, "'\\''")}'`, `duration ${Math.max(d, 1 / fps).toFixed(4)}`);
  });
  // The concat demuxer ignores the last duration unless the last file is repeated.
  lines.push(lines[lines.length - 2]!);
  const list = join(workDir, 'frames.ffconcat');
  writeFileSync(list, lines.join('\n') + '\n', 'utf8');
  await ffmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', list, '-an', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', String(fps), '-t', ((toMs - fromMs) / 1000).toFixed(3), '-movflags', '+faststart', out]);
}
