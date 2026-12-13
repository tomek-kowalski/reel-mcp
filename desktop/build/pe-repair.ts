// Repairs Windows DLLs whose Authenticode signature was cut off by a redistributor.
//
// Remotion's compositor ships msvcr100.dll (Microsoft C runtime 10.0.40219.473) and zlib1.dll
// (zlib 2.2.11) with the signature bytes removed but the PE "certificate table" entry still pointing
// past the end of the file. Windows then treats the files as malformed: they cannot be signed
// ("not a valid Win32 application") and their signature state is broken. Clearing the dangling
// entry (and the PE checksum that covers it) restores a well-formed unsigned DLL. Code and data are
// not changed, so the library behaves exactly as before.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SECURITY_DIR = 4; // IMAGE_DIRECTORY_ENTRY_SECURITY

interface PeLayout {
  optional: number;
  checksumOffset: number;
  securityEntry: number;
}

function layout(b: Buffer): PeLayout | null {
  if (b.length < 0x40 || b.readUInt16LE(0) !== 0x5a4d) return null; // "MZ"
  const pe = b.readUInt32LE(0x3c);
  if (pe + 24 > b.length || b.readUInt32LE(pe) !== 0x00004550) return null; // "PE\0\0"
  const optional = pe + 24;
  const magic = b.readUInt16LE(optional);
  const dataDirs = magic === 0x20b ? optional + 112 : magic === 0x10b ? optional + 96 : -1;
  if (dataDirs < 0) return null;
  const count = b.readUInt32LE(dataDirs - 4);
  if (count <= SECURITY_DIR || dataDirs + 8 * (SECURITY_DIR + 1) > b.length) return null;
  return { optional, checksumOffset: optional + 64, securityEntry: dataDirs + 8 * SECURITY_DIR };
}

/** True when the certificate table points outside the file (signature bytes missing). */
export function hasTruncatedSignature(b: Buffer): boolean {
  const l = layout(b);
  if (!l) return false;
  const offset = b.readUInt32LE(l.securityEntry);
  const size = b.readUInt32LE(l.securityEntry + 4);
  return size > 0 && offset + size > b.length;
}

/** Standard PE image checksum (as computed by CheckSumMappedFile). */
export function peChecksum(b: Buffer, checksumOffset: number): number {
  let sum = 0;
  const len = b.length;
  for (let i = 0; i + 1 < len; i += 2) {
    if (i === checksumOffset || i === checksumOffset + 2) continue;
    sum += b.readUInt16LE(i);
    sum = (sum & 0xffff) + (sum >>> 16);
  }
  if (len % 2) {
    sum += b[len - 1]!;
    sum = (sum & 0xffff) + (sum >>> 16);
  }
  sum = (sum & 0xffff) + (sum >>> 16);
  return (sum + len) >>> 0;
}

/** Returns a repaired copy, or null when the file needs no repair. */
export function repairTruncatedSignature(b: Buffer): Buffer | null {
  if (!hasTruncatedSignature(b)) return null;
  const l = layout(b)!;
  const out = Buffer.from(b);
  out.writeUInt32LE(0, l.securityEntry);
  out.writeUInt32LE(0, l.securityEntry + 4);
  out.writeUInt32LE(peChecksum(out, l.checksumOffset), l.checksumOffset);
  return out;
}

/** Repairs every affected .dll/.exe below a folder; returns the repaired paths. */
export function repairTruncatedSignaturesIn(dir: string): string[] {
  const repaired: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(dll|exe)$/i.test(e.name) && statSync(p).size > 0) {
        const fixed = repairTruncatedSignature(readFileSync(p));
        if (fixed) {
          writeFileSync(p, fixed);
          repaired.push(p);
        }
      }
    }
  };
  walk(dir);
  return repaired;
}
