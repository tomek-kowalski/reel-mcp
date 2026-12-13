import { openSync, readSync, closeSync, fstatSync } from 'node:fs';

export interface Box {
  type: string;
  offset: number;
  size: number;
}

/** Lists the top-level MP4 boxes (atoms) without reading the whole file. */
export function topLevelBoxes(file: string): Box[] {
  const fd = openSync(file, 'r');
  try {
    const total = fstatSync(fd).size;
    const boxes: Box[] = [];
    const header = Buffer.alloc(16);
    let offset = 0;
    while (offset + 8 <= total) {
      readSync(fd, header, 0, 16, offset);
      let size = header.readUInt32BE(0);
      const type = header.toString('latin1', 4, 8);
      if (size === 1) size = Number(header.readBigUInt64BE(8));
      else if (size === 0) size = total - offset;
      if (size < 8 || !/^[\x20-\x7e]{4}$/.test(type)) throw new Error(`Corrupt MP4 box at offset ${offset}`);
      boxes.push({ type, offset, size });
      offset += size;
    }
    if (offset !== total) throw new Error(`MP4 boxes end at ${offset}, file has ${total} bytes (truncated?)`);
    return boxes;
  } finally {
    closeSync(fd);
  }
}

/** Fast start = the moov box precedes mdat, so players can start before the download ends. */
export function isFastStart(file: string): boolean {
  const boxes = topLevelBoxes(file);
  const moov = boxes.findIndex((b) => b.type === 'moov');
  const mdat = boxes.findIndex((b) => b.type === 'mdat');
  return moov !== -1 && mdat !== -1 && moov < mdat;
}
