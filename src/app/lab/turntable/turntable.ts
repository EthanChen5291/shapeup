// Config and frame schedule for the turntable lab: one head, a list of try-on looks, one full
// turn. scripts/turntable-gif.mjs drives the page frame by frame to make the README GIF and
// the landing hero video.

import { SPLAT_ROW } from '@/lib/splat/splatMerge';

export interface TurntableParams {
  base: string;   // buzz-cut try-on base .splat (same-origin)
  meta: string;   // its meta.json sidecar (viewer transform); '' = the default transform
  size: number;   // canvas edge in CSS px (square)
  fov: number;    // vertical field of view; the camera distance stays the studio's, so this only crops
  y: number;      // world height the camera orbits and looks at
  bg: string;     // background colour (#rrggbb), or 'transparent' for a canvas with alpha
  hairAlpha: number; // extra opacity gain on the hair rows, on top of the cut's own (1 = as the studio draws it)
  hairFloor: number | null; // hair rows below this object z are left out (stray strands on the back); null = none
}

export const TURNTABLE_DEFAULTS: TurntableParams = {
  base: '/lab/turntable_base.splat',
  meta: '/lab/turntable_base.meta.json',
  size: 720,
  fov: 35,
  y: -0.2,
  bg: '#f6ecd8', // --biscuit: dark hair reads against it from every side
  hairAlpha: 1,
  hairFloor: null,
};

/** Same-origin absolute paths only: the page fetches whatever the URL names. Checked with the URL
 *  parser itself, which reads `\` as `/` and drops tabs and newlines, so `/\evil.com` and
 *  `/<TAB>/evil.com` (protocol-relative once parsed) are refused like `//evil.com`. */
const LOCAL_ORIGIN = 'http://local.invalid';
const localPath = (v: string | null, fallback: string) => {
  if (!v || !v.startsWith('/')) return fallback;
  try {
    return new URL(v, LOCAL_ORIGIN).origin === LOCAL_ORIGIN ? v : fallback;
  } catch {
    return fallback;
  }
};
const finite = (v: string | null, fallback: number) => {
  const n = v === null || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export function parseTurntableParams(q: URLSearchParams): TurntableParams {
  const d = TURNTABLE_DEFAULTS;
  const bg = q.get('bg');
  return {
    base: localPath(q.get('base'), d.base),
    meta: q.has('meta') && q.get('meta') === '' ? '' : localPath(q.get('meta'), d.meta),
    size: Math.min(2048, Math.max(64, Math.round(finite(q.get('size'), d.size)))),
    fov: Math.min(90, Math.max(5, finite(q.get('fov'), d.fov))),
    y: finite(q.get('y'), d.y),
    bg: bg === 'transparent' || (bg && /^#[0-9a-fA-F]{6}$/.test(bg)) ? bg : d.bg,
    hairAlpha: Math.min(16, Math.max(0.1, finite(q.get('alpha'), d.hairAlpha))),
    hairFloor: ((v) => (Number.isFinite(v) ? v : d.hairFloor))(finite(q.get('floor'), NaN)),
  };
}

/**
 * A merged try-on (the head's `headRows` rows, then the hair's: lib/splatMerge) without the hair
 * rows whose object z is below `floor` (z is up). For a cut whose lowest strands came out lying on
 * the wearer's back: the slicked-back cut left a clump on his shirt below the nape.
 */
export function dropHairBelow(merged: Uint8Array<ArrayBuffer>, headRows: number, floor: number): Uint8Array<ArrayBuffer> {
  const n = Math.floor(merged.length / SPLAT_ROW);
  const z = new DataView(merged.buffer, merged.byteOffset, merged.byteLength);
  const keep: number[] = [];
  for (let r = 0; r < n; r++) if (r < headRows || z.getFloat32(r * SPLAT_ROW + 8, true) >= floor) keep.push(r);
  if (keep.length === n) return merged;
  const out = new Uint8Array(keep.length * SPLAT_ROW);
  keep.forEach((r, i) => out.set(merged.subarray(r * SPLAT_ROW, (r + 1) * SPLAT_ROW), i * SPLAT_ROW));
  return out;
}

export interface TurntableFrame { angle: number; look: number }

/**
 * Frame `i` of a loop of `frames` frames over `looks` looks: the camera goes once around from
 * `start` radians (0 = face on; frame `frames` would be frame 0 again, so the loop closes), and
 * every look is held for the same number of frames, in order.
 */
export function turntableFrame(i: number, frames: number, looks: number, start = 0): TurntableFrame {
  const n = Math.max(1, Math.floor(frames));
  const k = ((Math.floor(i) % n) + n) % n;
  return { angle: start + (2 * Math.PI * k) / n, look: Math.min(Math.max(1, looks) - 1, Math.floor((k * Math.max(1, looks)) / n)) };
}
