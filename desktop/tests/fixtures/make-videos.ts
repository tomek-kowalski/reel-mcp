import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ffmpeg } from '../../src/validation/ffmpeg.ts';
import { encodePng } from '../../src/validation/png.ts';

/** A test clip with a unique background colour so its presence in a render can be detected. */
export interface ClipFixture {
  file: string;
  color: [number, number, number];
  kind: string;
}

function frames(dir: string, w: number, h: number, count: number, color: [number, number, number]): void {
  mkdirSync(dir, { recursive: true });
  for (let i = 0; i < count; i++) {
    const data = new Uint8Array(w * h * 4);
    const sx = Math.round(((i % 40) / 40) * (w - h / 3));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // Moving white square with a checker texture (motion + detail), on the marker colour.
        const inSq = x >= sx && x < sx + h / 3 && y >= h / 3 && y < (2 * h) / 3;
        const v = inSq ? (((x >> 3) + (y >> 3)) % 2 ? 255 : 200) : -1;
        data.set(v >= 0 ? [v, v, v, 255] : [...color, 255], (y * w + x) * 4);
      }
    }
    writeFileSync(join(dir, `f${String(i).padStart(4, '0')}.png`), encodePng({ width: w, height: h, data }));
  }
}

function wav(file: string, seconds: number, silentFirst = 0, freq = 330): void {
  const sr = 48_000;
  const n = Math.round(seconds * sr);
  const data = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    const v = i / sr < silentFirst ? 0 : Math.round(Math.sin((2 * Math.PI * freq * i) / sr) * 0.3 * 32767);
    data.writeInt16LE(v, i * 4);
    data.writeInt16LE(v, i * 4 + 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'latin1');
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVEfmt ', 8, 'latin1');
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(sr, 24);
  h.writeUInt32LE(sr * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36, 'latin1');
  h.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([h, data]));
}

/** Creates five real clips in different containers, codecs, orientations and frame rates. */
export async function makeVideoFixtures(dir: string): Promise<Record<string, ClipFixture>> {
  mkdirSync(dir, { recursive: true });
  const work = join(dir, '_frames');
  const out: Record<string, ClipFixture> = {};

  // 1. Horizontal 16:9 H.264 MP4, 25 fps, with sound after 2 s of silence (Polish file name).
  frames(join(work, 'h'), 320, 180, 120, [230, 30, 200]);
  wav(join(work, 'h.wav'), 12, 2);
  out.horizontal = { file: join(dir, 'Prezentacja mebli 16x9.mp4'), color: [230, 30, 200], kind: 'horizontal-h264-audio' };
  await ffmpeg(['-y', '-framerate', '10', '-i', join(work, 'h', 'f%04d.png'), '-i', join(work, 'h.wav'), '-vf', 'scale=1920:1080', '-r', '25', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', out.horizontal.file]);

  // 2. Phone recording: HEVC in MOV, stored landscape with 90° rotation metadata (plays vertical).
  frames(join(work, 'v'), 320, 180, 80, [20, 200, 220]);
  const tmpMov = join(work, 'v.mov');
  await ffmpeg(['-y', '-framerate', '10', '-i', join(work, 'v', 'f%04d.png'), '-vf', 'scale=1920:1080', '-r', '30', '-c:v', 'libx265', '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1', tmpMov]);
  out.phone = { file: join(dir, 'IMG_0042.MOV'), color: [20, 200, 220], kind: 'phone-hevc-rotated' };
  await ffmpeg(['-y', '-display_rotation', '90', '-i', tmpMov, '-c', 'copy', out.phone.file]);

  // 3. Square VP9 WebM with sound.
  frames(join(work, 's'), 200, 200, 60, [240, 220, 20]);
  wav(join(work, 's.wav'), 6, 0, 440);
  out.square = { file: join(dir, 'kwadrat.webm'), color: [240, 220, 20], kind: 'square-vp9-audio' };
  await ffmpeg(['-y', '-framerate', '10', '-i', join(work, 's', 'f%04d.png'), '-i', join(work, 's.wav'), '-vf', 'scale=1080:1080', '-r', '30', '-c:v', 'libvpx-vp9', '-b:v', '1M', '-pix_fmt', 'yuv420p', '-c:a', 'libopus', '-shortest', out.square.file]);

  // 4. Old 4:3 camera clip: MJPEG in AVI, no sound.
  frames(join(work, 'a'), 160, 120, 50, [40, 200, 60]);
  out.avi = { file: join(dir, 'stary film 4x3.avi'), color: [40, 200, 60], kind: '4x3-mjpeg-avi' };
  await ffmpeg(['-y', '-framerate', '10', '-i', join(work, 'a', 'f%04d.png'), '-vf', 'scale=640:480', '-r', '24', '-c:v', 'mjpeg', '-q:v', '4', '-pix_fmt', 'yuvj420p', out.avi.file]);

  // 5. Variable frame rate MKV (frames with uneven durations).
  frames(join(work, 'f'), 320, 180, 40, [250, 130, 20]);
  const list = Array.from({ length: 40 }, (_, i) => `file '${join(work, 'f', `f${String(i).padStart(4, '0')}.png`).replace(/\\/g, '/')}'\nduration ${(i % 3 === 0 ? 0.2 : 0.05).toFixed(3)}`).join('\n');
  writeFileSync(join(work, 'vfr.txt'), `${list}\n`);
  out.vfr = { file: join(dir, 'zmienny klatkaz.mkv'), color: [250, 130, 20], kind: 'vfr-mkv' };
  await ffmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', join(work, 'vfr.txt'), '-vf', 'scale=1280:720', '-fps_mode', 'vfr', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', out.vfr.file]);

  rmSync(work, { recursive: true, force: true });
  return out;
}
