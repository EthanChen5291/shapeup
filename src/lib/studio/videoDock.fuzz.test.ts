// Fuzzing the floating video card's geometry and stored state: for random frames, panels, card
// sizes, offsets and pointer positions the card stays inside the frame, a normalised offset is
// stable, docking keeps its hysteresis (and returnRoom really is enough room to come back), sizes
// and drag widths stay in their clamps, and anything in storage (junk, NaN, a storage that
// throws) reads back as a valid value. Seeded: a failure names its seed; replay it with
// FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import {
  DOCK_BOTTOM_INSET, DOCK_INSET, DOCK_NUDGE, DOCK_HOME, DOCK_MIN_HEIGHT, DOCK_MIN_WIDTH, clampFloatSize, decideDock, dockRect, dockWidth, dropTargetFor,
  floatWidthForDrag, nearBox, normalizeDockOffset, nudgeDockOffset, readDockOffset, readDockPlacement, readFloatSize, returnRoom,
  writeDockOffset, writeDockPlacement, writeFloatSize, type Box,
} from './videoDock';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

const box = (r: Rng): Box => ({ left: r.range(-200, 800), top: r.range(-200, 800), width: r.pick([0, r.range(0, 3000)]), height: r.pick([0, r.range(0, 2000)]) });
const offset = (r: Rng) => ({ dx: r.pick([0, r.range(-5000, 5000), 1e12, -1e12]), dy: r.pick([0, r.range(-5000, 5000), 1e12, -1e12]) });

describe('dock geometry (fuzz)', () => {
  it('the card stays inside the frame (when it fits), and a normalised offset is stable and lands it in the same place', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const frame = box(r), width = dockWidth(frame.width, r.range(0, 900)), card = r.range(0, 800), o = offset(r);
      const rect = dockRect(frame, width, card, o);
      expect(Number.isFinite(rect.left) && Number.isFinite(rect.top), label).toBe(true);
      expect(rect.left, label).toBeGreaterThanOrEqual(Math.round(frame.left + DOCK_INSET));
      expect(rect.top, label).toBeGreaterThanOrEqual(Math.round(frame.top + DOCK_INSET));
      if (frame.width >= width + 2 * DOCK_INSET) expect(rect.left + width, label).toBeLessThanOrEqual(frame.left + frame.width - DOCK_INSET + 0.5);
      if (frame.height >= card + DOCK_INSET + DOCK_BOTTOM_INSET) expect(rect.top + card, label).toBeLessThanOrEqual(frame.top + frame.height - DOCK_BOTTOM_INSET + 0.5);
      const n = normalizeDockOffset(frame, width, card, o);
      expect(normalizeDockOffset(frame, width, card, n), label).toEqual(n);
      expect(dockRect(frame, width, card, n), label).toEqual(rect);
    }
  });

  it('dockWidth fits the frame; docking is sticky; returnRoom is exactly enough to take the card back', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const fw = r.range(0, 3000), w = dockWidth(fw, r.range(0, 1000));
      expect(w >= 0 && w <= Math.max(0, fw - 2 * DOCK_INSET) + 0.5, `${label}: ${w} in ${fw}`).toBe(true);
      const free = r.range(-500, 1500), card = r.range(0, 800);
      if (decideDock(false, free, card)) expect(decideDock(true, free, card), label).toBe(true);
      const room = returnRoom(free, card);
      expect(room, label).toBeGreaterThanOrEqual(0);
      expect(decideDock(true, free + room, card), `${label}: free ${free} + room ${room}, card ${card}`).toBe(false);
      if (room > 0) expect(decideDock(true, free + room - 1, card), label).toBe(true);
    }
  });

  it('floating size and drag width stay in their clamps; a wider drag is never narrower', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const frame = box(r);
      const size = clampFloatSize({ w: r.range(-100, 5000), h: r.range(-100, 5000) }, frame);
      const maxW = Math.max(DOCK_MIN_WIDTH, frame.width - 2 * DOCK_INSET), maxH = Math.max(DOCK_MIN_HEIGHT, frame.height - DOCK_INSET - DOCK_BOTTOM_INSET);
      expect(size.w >= Math.min(DOCK_MIN_WIDTH, maxW) - 0.5 && size.w <= maxW + 0.5, label).toBe(true);
      expect(size.h >= Math.min(DOCK_MIN_HEIGHT, maxH) - 0.5 && size.h <= maxH + 0.5, label).toBe(true);
      expect(clampFloatSize(size, frame), label).toEqual(size);
      const startW = r.range(50, 900), startH = r.pick([0, r.range(1, 900)]);
      const [a, b] = [r.range(-2000, 2000), r.range(-2000, 2000)].sort((p, q) => p - q);
      const wa = floatWidthForDrag(startW, startH, a, frame), wb = floatWidthForDrag(startW, startH, b, frame);
      expect(Number.isFinite(wa) && wb >= wa, `${label}: ${wa} → ${wb}`).toBe(true);
    }
  });

  it('a drop lands on the panel half it is over, else the frame, else nowhere; nudges move only by arrow keys', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const panel = box(r), frame = box(r), x = r.range(-300, 1500), y = r.range(-300, 1500);
      const t = dropTargetFor(x, y, panel, frame);
      if (nearBox(x, y, panel, 16)) expect(t, label).toBe(y < panel.top + panel.height / 2 ? 'top' : 'bottom');
      else expect(t, label).toBe(nearBox(x, y, frame, 0) ? 'float' : 'none');
      const o = offset(r), key = r.pick(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'a', '', 'arrowleft']);
      const moved = nudgeDockOffset(o, key);
      if (!key.startsWith('Arrow')) { expect(moved, label).toBeNull(); continue; }
      expect(Math.abs(moved!.dx - o.dx) + Math.abs(moved!.dy - o.dy), label).toBe(DOCK_NUDGE);
    }
  });
});

describe('stored dock state (fuzz)', () => {
  const junk = ['', 'null', '{}', '[]', '{"dx":1}', '{"dx":"1","dy":2}', '{"dx":1e999,"dy":0}', '{"w":0,"h":10}', '{"w":-5,"h":5}', '{"w":1e999,"h":5}', '{', 'top', 'TOP', ' float', 'auto', 'bottom', '"float"', '{"dx":NaN}'];
  it('reads junk as the defaults, a throwing storage as the defaults, and what it wrote as what it wrote', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(500); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const raw = r.pick([...junk, null]);
      const store = { getItem: () => raw, setItem() {}, removeItem() {} };
      const o = readDockOffset(store);
      expect(Number.isFinite(o.dx) && Number.isFinite(o.dy), `${label}: ${raw}`).toBe(true);
      const size = readFloatSize(store);
      expect(size === null || (size.w > 0 && size.h > 0), `${label}: ${raw}`).toBe(true);
      expect(['auto', 'top', 'bottom', 'float'], label).toContain(readDockPlacement(store));
      const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => { throw new Error('x'); } };
      expect(readDockOffset(throwing), label).toEqual(DOCK_HOME);
      expect(readFloatSize(throwing), label).toBeNull();
      expect(readDockPlacement(throwing), label).toBe('auto');
      expect(() => { writeDockOffset({ dx: 1, dy: 1 }, throwing); writeFloatSize({ w: 1, h: 1 }, throwing); writeDockPlacement('top', throwing); }, label).not.toThrow();
      const mem = new Map<string, string>();
      const memStore = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
      const off = { dx: Math.round(r.range(-500, 500)) || 0, dy: Math.round(r.range(-500, 500)) || 0 }; // (|| 0: no -0, which JSON cannot keep)
      writeDockOffset(off, memStore);
      expect(readDockOffset(memStore), label).toEqual(off.dx === 0 && off.dy === 0 ? DOCK_HOME : off);
      const fs = { w: r.range(1, 900), h: r.range(1, 900) };
      writeFloatSize(fs, memStore);
      expect(readFloatSize(memStore), label).toEqual(fs);
      const p = r.pick(['auto', 'top', 'bottom', 'float'] as const);
      writeDockPlacement(p, memStore);
      expect(readDockPlacement(memStore), label).toBe(p);
    }
  });
});
