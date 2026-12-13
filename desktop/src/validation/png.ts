import { deflateSync, inflateSync } from 'node:zlib';

/** Minimal PNG codec (8-bit gray, RGB, RGBA; no interlace) for frame analysis and contact sheets. */
export interface RgbaImage {
  width: number;
  height: number;
  /** RGBA, 4 bytes per pixel. */
  data: Uint8Array;
}

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function decodePng(buf: Buffer): RgbaImage {
  if (!buf.subarray(0, 8).equals(SIGNATURE)) throw new Error('Not a PNG file');
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Buffer | null = null;
  const idat: Buffer[] = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8]!;
      colorType = data[9]!;
      interlace = data[12]!;
    } else if (type === 'PLTE') palette = Buffer.from(data);
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || interlace !== 0) throw new Error(`Unsupported PNG (bit depth ${bitDepth}, interlace ${interlace})`);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`Unsupported PNG color type ${colorType}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = new Uint8Array(stride * height);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = new Uint8Array(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels]! : 0;
      const b = prev[x]!;
      const c = x >= channels ? prev[x - channels]! : 0;
      let v = line[x]!;
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 0xff;
    }
    pixels.set(cur, y * stride);
    prev = cur;
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = i * channels;
    const d = i * 4;
    if (colorType === 0) rgba.set([pixels[s]!, pixels[s]!, pixels[s]!, 255], d);
    else if (colorType === 4) rgba.set([pixels[s]!, pixels[s]!, pixels[s]!, pixels[s + 1]!], d);
    else if (colorType === 2) rgba.set([pixels[s]!, pixels[s + 1]!, pixels[s + 2]!, 255], d);
    else if (colorType === 6) rgba.set([pixels[s]!, pixels[s + 1]!, pixels[s + 2]!, pixels[s + 3]!], d);
    else if (colorType === 3 && palette) {
      const p = pixels[s]! * 3;
      rgba.set([palette[p]!, palette[p + 1]!, palette[p + 2]!, 255], d);
    }
  }
  return { width, height, data: rgba };
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

export function encodePng(img: RgbaImage): Buffer {
  const stride = img.width * 4;
  const raw = Buffer.alloc((stride + 1) * img.height);
  for (let y = 0; y < img.height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(img.data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.width, 0);
  ihdr.writeUInt32BE(img.height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

export interface ImageStats {
  meanLuma: number;
  stdLuma: number;
  /** Share of pixels with luma < 16. */
  darkRatio: number;
}

export function imageStats(img: RgbaImage): ImageStats {
  const n = img.width * img.height;
  let sum = 0;
  let sumSq = 0;
  let dark = 0;
  for (let i = 0; i < n; i++) {
    const d = i * 4;
    const y = 0.2126 * img.data[d]! + 0.7152 * img.data[d + 1]! + 0.0722 * img.data[d + 2]!;
    sum += y;
    sumSq += y * y;
    if (y < 16) dark++;
  }
  const mean = sum / n;
  return { meanLuma: mean, stdLuma: Math.sqrt(Math.max(0, sumSq / n - mean * mean)), darkRatio: dark / n };
}

/** Lays out images in a grid (all images must share a size). */
export function composeGrid(images: RgbaImage[], columns: number, gap = 8, background: [number, number, number] = [24, 24, 28]): RgbaImage {
  if (images.length === 0) throw new Error('No images');
  const w = images[0]!.width;
  const h = images[0]!.height;
  const rows = Math.ceil(images.length / columns);
  const width = columns * w + (columns + 1) * gap;
  const height = rows * h + (rows + 1) * gap;
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([...background, 255], i * 4);
  images.forEach((img, idx) => {
    if (img.width !== w || img.height !== h) throw new Error('All images must have the same size');
    const ox = gap + (idx % columns) * (w + gap);
    const oy = gap + Math.floor(idx / columns) * (h + gap);
    for (let y = 0; y < h; y++) {
      data.set(img.data.subarray(y * w * 4, (y + 1) * w * 4), ((oy + y) * width + ox) * 4);
    }
  });
  return { width, height, data };
}
