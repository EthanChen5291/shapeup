// Fuzzing the PLY readers: they parse whatever the URL serves, so on random, corrupt and truncated
// files they either return what the header promises or fail with an Error (a rejected promise the
// caller can catch; parseGaussianXYZ documents [] for a file it cannot read), and on files we
// write ourselves they read back exactly what was written. Seeded: a failure names its seed;
// replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseGaussianXYZ, parsePLY, parsePLYWithBBox } from './parsePLY';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

let served: ArrayBuffer = new ArrayBuffer(0);
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => served.slice(0) })));
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const text = (s: string) => new TextEncoder().encode(s);
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out.buffer;
};
const randomBytes = (r: Rng, n: number) => Uint8Array.from({ length: n }, () => r.int(0, 255));

/** A HairStep strand PLY: float64 xyz vertices, then int32 edge pairs. */
function strandPly(verts: number[][], edges: number[][], eol = '\n') {
  const head = text(['ply', 'format binary_little_endian 1.0', `element vertex ${verts.length}`, 'property double x', 'property double y', 'property double z',
    `element edge ${edges.length}`, 'property int vertex1', 'property int vertex2', 'end_header'].join(eol) + eol);
  const body = new DataView(new ArrayBuffer(verts.length * 24 + edges.length * 8));
  verts.forEach((v, i) => v.forEach((x, k) => body.setFloat64(i * 24 + k * 8, x, true)));
  edges.forEach((e, i) => e.forEach((x, k) => body.setInt32(verts.length * 24 + i * 8 + k * 4, x, true)));
  return join(head, new Uint8Array(body.buffer));
}

/** Whatever happened must be a result or an Error: never a rejection with a string, undefined or a hang. */
async function settle<T>(p: Promise<T>, label: string): Promise<T | null> {
  try {
    return await p;
  } catch (err) {
    expect(err, label).toBeInstanceOf(Error);
    return null;
  }
}

/** A corrupted variant of a PLY: random bytes, a cut, flipped bytes, or a header whose counts lie. */
function corrupt(r: Rng, good: ArrayBuffer): ArrayBuffer {
  const bytes = new Uint8Array(good.slice(0));
  switch (r.int(0, 4)) {
    case 0: return randomBytes(r, r.int(0, 200)).buffer;
    case 1: return bytes.slice(0, r.int(0, bytes.length)).buffer;
    case 2: for (let i = 0; i < r.int(1, 8); i++) bytes[r.int(0, bytes.length - 1)] = r.int(0, 255); return bytes.buffer;
    case 3: {
      const head = new TextDecoder().decode(bytes).split('end_header')[0];
      const lied = head.replace(/element vertex \d+/, `element vertex ${r.pick([0, 1, r.int(2, 5000), 99999999999999])}`)
        .replace(/element edge \d+/, `element edge ${r.pick([0, 1, r.int(2, 5000), -1])}`);
      return join(text(lied + 'end_header\n'), randomBytes(r, r.int(0, 300)));
    }
    default: return join(text(`ply\n${r.chance(0.5) ? 'element vertex ' : ''}${r.int(0, 9)}\n`), randomBytes(r, r.int(0, 50)), r.chance(0.5) ? text('end_header\n') : new Uint8Array(0));
  }
}

function randomStrands(r: Rng) {
  const n = r.int(0, 40);
  const verts = Array.from({ length: n }, () => [r.range(-2, 2), r.range(-2, 2), r.range(-2, 2)]);
  const edges = n < 2 ? [] : Array.from({ length: r.int(0, 40) }, () => [r.int(0, n - 1), r.int(0, n - 1)]);
  return { verts, edges };
}

describe('parsePLY / parsePLYWithBBox (fuzz)', () => {
  it('read back exactly what was written: positions, edge indices and the bounding box (LF and CRLF headers)', async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(60); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const { verts, edges } = randomStrands(r);
      served = strandPly(verts, edges, r.chance(0.5) ? '\n' : '\r\n');
      const geo = await parsePLY('/hair.ply');
      const { geometry, bbox } = await parsePLYWithBBox('/hair.ply');
      for (const g of [geo, geometry]) {
        expect(Array.from(g.getAttribute('position').array), label).toEqual(verts.flat().map(Math.fround));
        expect(Array.from(g.getIndex()!.array), label).toEqual(edges.flat());
      }
      if (verts.length) {
        expect(bbox.minX, label).toBe(Math.min(...verts.map((v) => v[0])));
        expect(bbox.maxZ, label).toBe(Math.max(...verts.map((v) => v[2])));
      }
    }
  });

  it('on corrupt, truncated and lying files: a geometry as big as the header says, or an Error', async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(120); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const { verts, edges } = randomStrands(r);
      served = corrupt(r, strandPly(verts, edges));
      for (const read of [() => parsePLY('/x.ply'), async () => (await parsePLYWithBBox('/x.ply')).geometry]) {
        const geo = await settle(read(), label);
        if (!geo) continue;
        const count = Number(new TextDecoder().decode(served).match(/element vertex (\d+)/)?.[1]);
        expect(geo.getAttribute('position').count, label).toBe(count);
      }
    }
  });

  it('a failed download is an Error that names the status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) })));
    await expect(parsePLY('/gone.ply')).rejects.toThrow(/404/);
    await expect(parsePLYWithBBox('/gone.ply')).rejects.toThrow(/404/);
    await expect(parseGaussianXYZ('/gone.ply')).resolves.toEqual([]);
  });
});

/** A Gaussian-splat PLY: float32 x y z among other properties of random types. */
function gaussianPly(r: Rng, points: number[][], eol = '\n') {
  const props: Array<[string, string]> = [];
  const types = ['float', 'double', 'uchar', 'short', 'int', 'float32', 'uint8'];
  const extra = () => { for (let i = r.int(0, 3); i > 0; i--) props.push([r.pick(types), `f_rest_${props.length}`]); };
  extra(); props.push(['float', 'x']); extra(); props.push(['float', 'y']); props.push(['float', 'z']); extra();
  const size: Record<string, number> = { float: 4, float32: 4, double: 8, uchar: 1, uint8: 1, short: 2, int: 4 };
  const stride = props.reduce((n, [t]) => n + size[t], 0);
  const head = text(['ply', 'format binary_little_endian 1.0', `element vertex ${points.length}`, ...props.map(([t, n]) => `property ${t} ${n}`), 'end_header'].join(eol) + eol);
  const body = new DataView(new ArrayBuffer(points.length * stride));
  points.forEach((p, i) => {
    let off = i * stride;
    for (const [t, n] of props) {
      if (n === 'x' || n === 'y' || n === 'z') body.setFloat32(off, p['xyz'.indexOf(n)], true);
      off += size[t];
    }
  });
  return join(head, new Uint8Array(body.buffer));
}

describe('parseGaussianXYZ (fuzz)', () => {
  it('reads every step-th centre wherever x, y and z sit among the other properties (LF and CRLF headers)', async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(60); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const points = Array.from({ length: r.int(0, 60) }, () => [r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)].map(Math.fround));
      const step = r.int(1, 7);
      served = gaussianPly(r, points, r.chance(0.5) ? '\n' : '\r\n');
      const got = await parseGaussianXYZ('/head.ply', step);
      expect(got, label).toEqual(points.filter((_, i) => i % step === 0).map(([x, y, z]) => ({ x, y, z })));
    }
  });

  it('on corrupt and truncated files: [] or centres, never a throw (its documented answer to a file it cannot read)', async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(120); run++) {
      const r = rng(seed + run);
      const points = Array.from({ length: r.int(1, 30) }, () => [r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)]);
      served = corrupt(r, gaussianPly(r, points));
      const got = await parseGaussianXYZ('/head.ply', r.int(1, 5));
      expect(Array.isArray(got), `FUZZ_SEED=${seed + run}`).toBe(true);
    }
  });

  // Fixed 2026-12-02: a body shorter than the header's vertex count used to make DataView.getFloat32
  // throw a RangeError; the body length is now checked against the header first.
  it('a truncated body resolves to [] like every other unreadable file', async () => {
    const r = rng(1);
    const good = new Uint8Array(gaussianPly(r, [[0, 0, 0], [1, 1, 1], [2, 2, 2]]));
    served = good.slice(0, good.length - 4).buffer;
    await expect(parseGaussianXYZ('/head.ply', 1)).resolves.toEqual([]);
  });

  it('a step of 0, below 0 or NaN reads every centre (it used to loop forever); a fractional one rounds down', async () => {
    const points = [[0, 0, 0], [1, 1, 1], [2, 2, 2]];
    served = gaussianPly(rng(2), points);
    const all = points.map(([x, y, z]) => ({ x, y, z }));
    for (const step of [0, -2, NaN]) await expect(parseGaussianXYZ('/head.ply', step)).resolves.toEqual(all);
    await expect(parseGaussianXYZ('/head.ply', 2.7)).resolves.toEqual([all[0], all[2]]);
  });
});

describe('a header that claims more vertices than the body holds', () => {
  it('is an Error before anything is allocated, for parsePLY and parsePLYWithBBox; [] for parseGaussianXYZ', async () => {
    const head = (n: number) => text(['ply', 'format binary_little_endian 1.0', `element vertex ${n}`, 'property double x', 'property double y', 'property double z', 'end_header', ''].join('\n'));
    const ArrayCtor = Float32Array;
    const made = vi.fn();
    vi.stubGlobal('Float32Array', new Proxy(ArrayCtor, { construct(t, args) { made(args[0]); return new t(...(args as [number])); } }));
    for (const n of [2, 1e9, 99999999999999]) {
      served = join(head(n), new Uint8Array(24)); // room for one vertex
      await expect(parsePLY('/x.ply')).rejects.toThrow(/body is only 24 bytes/);
      await expect(parsePLYWithBBox('/x.ply')).rejects.toThrow(/body is only 24 bytes/);
      await expect(parseGaussianXYZ('/x.ply', 1)).resolves.toEqual([]);
    }
    expect(made).not.toHaveBeenCalled();
  });
});
