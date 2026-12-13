import { describe, expect, it } from 'vitest';
import { hasTruncatedSignature, peChecksum, repairTruncatedSignature } from '../../build/pe-repair.ts';

/** Minimal PE32+ image: DOS header, PE signature, file header, optional header with 16 data directories. */
function fakePe(security: { offset: number; size: number }, bodyLength = 512): Buffer {
  const pe = 0x80;
  const optional = pe + 24;
  const b = Buffer.alloc(optional + 240 + bodyLength, 0x11);
  b.writeUInt16LE(0x5a4d, 0);
  b.writeUInt32LE(pe, 0x3c);
  b.writeUInt32LE(0x00004550, pe);
  b.writeUInt16LE(0x8664, pe + 4);
  b.writeUInt16LE(240, pe + 20);
  b.writeUInt16LE(0x20b, optional);
  b.writeUInt32LE(0xdeadbeef, optional + 64); // stale checksum
  b.writeUInt32LE(16, optional + 108); // NumberOfRvaAndSizes
  b.writeUInt32LE(security.offset, optional + 112 + 8 * 4);
  b.writeUInt32LE(security.size, optional + 112 + 8 * 4 + 4);
  return b;
}

describe('truncated Authenticode signature repair', () => {
  it('detects a certificate table that points past the end of the file', () => {
    const b = fakePe({ offset: 0, size: 0 });
    expect(hasTruncatedSignature(b)).toBe(false);
    expect(hasTruncatedSignature(fakePe({ offset: b.length, size: 6808 }))).toBe(true);
  });

  it('clears only the dangling entry and writes a valid checksum', () => {
    const broken = fakePe({ offset: 0, size: 0 });
    const optional = 0x80 + 24;
    broken.writeUInt32LE(broken.length, optional + 112 + 32);
    broken.writeUInt32LE(13112, optional + 112 + 36);
    const fixed = repairTruncatedSignature(broken)!;
    expect(fixed).not.toBeNull();
    expect(hasTruncatedSignature(fixed)).toBe(false);
    expect(fixed.readUInt32LE(optional + 112 + 32)).toBe(0);
    expect(fixed.readUInt32LE(optional + 112 + 36)).toBe(0);
    expect(fixed.readUInt32LE(optional + 64)).toBe(peChecksum(fixed, optional + 64));
    // Everything outside the entry and the checksum is unchanged (code and data untouched).
    const differing = [...fixed.keys()].filter((i) => fixed[i] !== broken[i]);
    expect(differing.every((i) => (i >= optional + 64 && i < optional + 68) || (i >= optional + 144 && i < optional + 152))).toBe(true);
  });

  it('leaves intact files, valid signatures and non-PE files alone', () => {
    const pe = fakePe({ offset: 0, size: 0 });
    expect(repairTruncatedSignature(pe)).toBeNull();
    const signed = fakePe({ offset: 600, size: 100 }, 800);
    expect(repairTruncatedSignature(signed)).toBeNull();
    expect(repairTruncatedSignature(Buffer.from('not a program'))).toBeNull();
  });
});
