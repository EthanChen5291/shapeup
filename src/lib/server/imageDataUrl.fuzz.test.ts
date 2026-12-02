// Fuzzing the image upload checks: the data URL and the raw bytes come straight from a client, so
// on random, corrupt, truncated and lying input they never throw, never accept more bytes, pixels
// or a bigger edge than asked, and read back the dimensions an encoder wrote into a PNG, JPEG or
// WebP header. Seeded: a failure names its seed; replay it with FUZZ_SEED=<seed>, look harder with
// FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { parseImageDataUrl, readImageDimensions, sanitizeOutputName, sniffImageMime, type AllowedImageMime } from './imageDataUrl';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

const randomBytes = (r: Rng, n: number) => Buffer.from(Array.from({ length: n }, () => r.int(0, 255)));

/** A minimal image header of each kind carrying the given dimensions (what readImageDimensions reads). */
function png(w: number, h: number) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
}
function jpeg(r: Rng, w: number, h: number) {
  const parts: Buffer[] = [Buffer.from([0xff, 0xd8])];
  // Some segments before the frame header (APPn, COM, DQT), each with its own length.
  for (let i = r.int(0, 3); i > 0; i--) {
    const len = r.int(2, 40);
    const seg = Buffer.alloc(2 + len);
    seg[0] = 0xff; seg[1] = r.pick([0xe0, 0xe1, 0xfe, 0xdb, 0xc4]); seg.writeUInt16BE(len, 2);
    parts.push(seg);
  }
  const sof = Buffer.alloc(2 + 17);
  sof[0] = 0xff; sof[1] = r.pick([0xc0, 0xc1, 0xc2]); sof.writeUInt16BE(17, 2); sof[4] = 8; sof.writeUInt16BE(h, 5); sof.writeUInt16BE(w, 7);
  parts.push(sof, Buffer.from([0xff, 0xda]));
  return Buffer.concat(parts);
}
function webp(r: Rng, w: number, h: number): { bytes: Buffer; w: number; h: number } {
  const b = Buffer.alloc(40);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(32, 4); b.write('WEBP', 8, 'ascii');
  const kind = r.int(0, 2);
  if (kind === 0) { // VP8X: 24-bit (w-1), (h-1)
    w = Math.min(w, 1 << 24); h = Math.min(h, 1 << 24);
    b.write('VP8X', 12, 'ascii'); b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3);
  } else if (kind === 1) { // VP8L: 14-bit (w-1), (h-1) packed after the 0x2f signature
    w = Math.min(w, 1 << 14); h = Math.min(h, 1 << 14);
    b.write('VP8L', 12, 'ascii'); b[20] = 0x2f;
    const bits = (w - 1) | ((h - 1) << 14);
    b[21] = bits & 0xff; b[22] = (bits >> 8) & 0xff; b[23] = (bits >> 16) & 0xff; b[24] = (bits >> 24) & 0xff;
  } else { // VP8 (lossy): 14-bit w, h after the 9d 01 2a start code
    w = Math.max(1, w & 0x3fff); h = Math.max(1, h & 0x3fff);
    b.write('VP8 ', 12, 'ascii'); b[23] = 0x9d; b[24] = 0x01; b[25] = 0x2a; b.writeUInt16LE(w, 26); b.writeUInt16LE(h, 28);
  }
  return { bytes: b, w, h };
}

function image(r: Rng): { mime: AllowedImageMime; bytes: Buffer; w: number; h: number } {
  const w = r.pick([1, r.int(1, 6000), r.int(1, 65535)]), h = r.pick([1, r.int(1, 6000), r.int(1, 65535)]);
  const kind = r.int(0, 2);
  if (kind === 0) return { mime: 'image/png', bytes: png(w, h), w, h };
  if (kind === 1) return { mime: 'image/jpeg', bytes: jpeg(r, w, h), w, h };
  return { mime: 'image/webp', ...webp(r, w, h) };
}

/** Bytes mangled the ways an upload can be: cut, flipped, padded, swapped for noise. */
function mangle(r: Rng, b: Buffer): Buffer {
  const out = Buffer.from(b);
  switch (r.int(0, 3)) {
    case 0: return out.subarray(0, r.int(0, out.length));
    case 1: for (let i = r.int(1, 6); i > 0; i--) out[r.int(0, out.length - 1)] = r.int(0, 255); return out;
    case 2: return Buffer.concat([out, randomBytes(r, r.int(1, 50))]);
    default: return randomBytes(r, r.int(0, 80));
  }
}

describe('readImageDimensions / sniffImageMime (fuzz)', () => {
  it('read back the dimensions written into a PNG, JPEG or WebP header, and sniff the right type', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(500); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const img = image(r);
      expect(readImageDimensions(img.bytes, img.mime), `${label}: ${img.mime} ${img.w}x${img.h}`).toEqual({ width: img.w, height: img.h });
      expect(sniffImageMime(img.bytes), label).toBe(img.mime);
    }
  });

  it('never throw on corrupt, truncated or random bytes; a sniffed type always has readable dimensions', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const bytes = mangle(r, image(r).bytes);
      let sniffed: AllowedImageMime | null = null;
      expect(() => { sniffed = sniffImageMime(bytes); }, `${label}: ${bytes.toString('hex').slice(0, 120)}`).not.toThrow();
      for (const mime of ['image/png', 'image/jpeg', 'image/webp'] as const) {
        const dims = readImageDimensions(bytes, mime);
        if (dims) expect(Number.isInteger(dims.width) && Number.isInteger(dims.height) && dims.width >= 0 && dims.height >= 0, label).toBe(true);
      }
      if (sniffed) expect(readImageDimensions(bytes, sniffed), label).not.toBeNull();
    }
  });
});

describe('parseImageDataUrl (fuzz)', () => {
  it('never throws on any value; accepts only within maxBytes, maxDimension and maxPixels, with the dimensions in the bytes', () => {
    const seed = fuzzSeed();
    const junk = [undefined, null, 0, {}, [], 'data:', 'data:image/png;base64,', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,@@@', 'DATA:image/png;base64,AAAA',
      'data:image/png;base64,AAAA\n', 'data:image/gif;base64,R0lGODlh', 'data:image/png;charset=utf-8;base64,AAAA', 'data:image/jpg;base64,/9j/'];
    for (let run = 0; run < fuzzRuns(400); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const img = image(r);
      const bytes = r.chance(0.6) ? img.bytes : mangle(r, img.bytes);
      const declared = r.chance(0.8) ? img.mime.slice(6) : r.pick(['png', 'jpeg', 'jpg', 'webp']);
      const input = r.chance(0.15) ? r.pick(junk) : `data:image/${declared};base64,${bytes.toString('base64')}${r.chance(0.1) ? r.pick(['=', '==', ' ', '%']) : ''}`;
      const opts = { maxBytes: r.pick([10, 40, 1000, 10_000_000]), maxPixels: r.chance(0.5) ? undefined : r.int(1, 50_000_000), maxDimension: r.chance(0.5) ? undefined : r.int(1, 8000) };
      let res: ReturnType<typeof parseImageDataUrl> | undefined;
      expect(() => { res = parseImageDataUrl(input, opts); }, label).not.toThrow();
      if (!res!.ok) { expect(typeof res!.error, label).toBe('string'); continue; }
      const ok = res!;
      expect(ok.buffer.length, label).toBeLessThanOrEqual(opts.maxBytes);
      expect(ok.width > 0 && ok.height > 0, label).toBe(true);
      expect(Math.max(ok.width, ok.height), label).toBeLessThanOrEqual(opts.maxDimension ?? 5000);
      expect(ok.width * ok.height, label).toBeLessThanOrEqual(opts.maxPixels ?? 12_000_000);
      expect(readImageDimensions(ok.buffer, ok.mimeType), label).toEqual({ width: ok.width, height: ok.height });
      const declaredType = (input as string).match(/^data:image\/(\w+);/)?.[1];
      expect(ok.mimeType, label).toBe(declaredType === 'jpg' ? 'image/jpeg' : `image/${declaredType}`);
    }
  });

  it('sanitizeOutputName: the trimmed name only when it is 1–64 of [A-Za-z0-9_-], else the fallback', () => {
    const seed = fuzzSeed();
    const chars = [...'abcXYZ019_-', ' ', '.', '/', '\\', '\u0000', 'é', '\n', '😀'];
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const raw = Array.from({ length: r.pick([0, 1, r.int(0, 70)]) }, () => r.pick(chars)).join('');
      const input = r.chance(0.05) ? r.pick([undefined, null, 5, {}]) : raw;
      const out = sanitizeOutputName(input, 'fallback');
      if (out !== 'fallback') {
        expect(out, `FUZZ_SEED=${seed + run}: ${JSON.stringify(input)}`).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
        expect(out, `FUZZ_SEED=${seed + run}`).toBe((input as string).trim());
      }
    }
  });
});
