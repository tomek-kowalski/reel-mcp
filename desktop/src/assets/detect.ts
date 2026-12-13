import { closeSync, openSync, readSync } from 'node:fs';
import { extname } from 'node:path';

export type DetectedType =
  | { kind: 'image'; format: 'jpeg' | 'png' | 'gif' | 'webp' | 'bmp' | 'avif' | 'tiff' | 'svg' | 'ico' }
  | { kind: 'image'; format: 'heic'; unsupported: true }
  | { kind: 'video'; format: 'mp4' | 'mov' | 'webm' | 'mkv' | 'avi' }
  | { kind: 'audio'; format: 'mp3' | 'wav' | 'm4a' | 'ogg' | 'aac' | 'flac' }
  | { kind: 'unknown' };

function head(file: string, n = 64): Buffer {
  const fd = openSync(file, 'r');
  try {
    const b = Buffer.alloc(n);
    const read = readSync(fd, b, 0, n, 0);
    return b.subarray(0, read);
  } finally {
    closeSync(fd);
  }
}

/** Detects the real file type from its first bytes (extensions are often wrong). */
export function detectType(file: string): DetectedType {
  const b = head(file);
  const ascii = b.toString('latin1');
  const ext = extname(file).toLowerCase().slice(1);
  if (b[0] === 0xff && b[1] === 0xd8) return { kind: 'image', format: 'jpeg' };
  if (ascii.startsWith('\x89PNG')) return { kind: 'image', format: 'png' };
  if (ascii.startsWith('GIF8')) return { kind: 'image', format: 'gif' };
  if (ascii.startsWith('BM')) return { kind: 'image', format: 'bmp' };
  if (ascii.startsWith('II*\0') || ascii.startsWith('MM\0*')) return { kind: 'image', format: 'tiff' };
  if (ascii.startsWith('\0\0\x01\0')) return { kind: 'image', format: 'ico' };
  if (ascii.startsWith('RIFF')) {
    const sub = ascii.slice(8, 12);
    if (sub === 'WEBP') return { kind: 'image', format: 'webp' };
    if (sub === 'WAVE') return { kind: 'audio', format: 'wav' };
    if (sub === 'AVI ') return { kind: 'video', format: 'avi' };
  }
  if (ascii.slice(4, 8) === 'ftyp') {
    const brand = ascii.slice(8, 12);
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand)) return { kind: 'image', format: 'heic', unsupported: true };
    if (/^(avif|avis)$/.test(brand)) return { kind: 'image', format: 'avif' };
    if (/^M4A/.test(brand)) return { kind: 'audio', format: 'm4a' };
    if (brand === 'qt  ') return { kind: 'video', format: 'mov' };
    return { kind: 'video', format: 'mp4' };
  }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { kind: 'video', format: ext === 'webm' ? 'webm' : 'mkv' };
  if (ascii.startsWith('ID3') || (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0 && ext !== 'aac')) return { kind: 'audio', format: 'mp3' };
  if (b[0] === 0xff && (b[1]! & 0xf6) === 0xf0) return { kind: 'audio', format: 'aac' };
  if (ascii.startsWith('OggS')) return { kind: 'audio', format: 'ogg' };
  if (ascii.startsWith('fLaC')) return { kind: 'audio', format: 'flac' };
  if (/<svg[\s>]/i.test(ascii) || (/^\s*<\?xml/.test(ascii) && ext === 'svg')) return { kind: 'image', format: 'svg' };
  return { kind: 'unknown' };
}
