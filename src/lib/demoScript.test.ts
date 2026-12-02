import { describe, expect, it } from 'vitest';
import {
  RACK_INTRO, RACK_OUTRO, STEADY_FINALE_TURN, STEADY_TURN, TURN_SCREENS, autoScroll, clipAngleAt, clipTimeAt, follow, rackFrame, rackLength, rackOutro, rackPlace, rackStops, rackTurns, rackY, type Pace, type ReelMotion,
} from './demoScript';

const COUNT = 16;
const stops = rackStops(COUNT);
const sweep = (from: number, to: number, n: number) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
/** How far round the head is, in turns, `y` screens into the section. */
const turnAt = (y: number) => rackFrame(rackPlace(stops, y), COUNT).turn;
const last = stops[COUNT - 1];

describe('rackStops', () => {
  it('has one increasing stop per request, the first at TURN_SCREENS', () => {
    expect(stops).toHaveLength(COUNT);
    expect(stops[0]).toBe(TURN_SCREENS);
    stops.forEach((s, i) => { if (i) expect(s).toBeGreaterThan(stops[i - 1]); });
  });
  it('spaces them closer and closer together, the first measured from the end of the intro, the last gap at least 0.06', () => {
    const gaps = stops.map((s, i) => s - (i ? stops[i - 1] : RACK_INTRO));
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThan(gaps[i - 1]);
    expect(gaps[COUNT - 1]).toBeGreaterThanOrEqual(0.06);
  });
  it('is empty for no requests', () => {
    expect(rackStops(0)).toEqual([]);
  });
});

describe('rackLength', () => {
  it('is the last stop plus the outro, so greater than the last stop', () => {
    expect(rackLength(COUNT)).toBeCloseTo(stops[COUNT - 1] + RACK_OUTRO, 9);
    expect(rackLength(COUNT)).toBeGreaterThan(stops[COUNT - 1]);
  });
});

describe('rackPlace', () => {
  it('is -1 at and above the top of the section', () => {
    expect(rackPlace(stops, 0)).toBe(-1);
    expect(rackPlace(stops, -2)).toBe(-1);
  });
  it('is 0 at RACK_INTRO and k at stop k-1', () => {
    expect(rackPlace(stops, RACK_INTRO)).toBeCloseTo(0, 9);
    stops.forEach((s, k) => expect(rackPlace(stops, s)).toBeCloseTo(k + 1, 9));
  });
  it('rises from -1 to 0 through the intro', () => {
    expect(rackPlace(stops, RACK_INTRO / 2)).toBeCloseTo(-0.5, 9);
  });
  it('runs between count and count + 1 through the outro, and stops there', () => {
    const mid = rackPlace(stops, stops[COUNT - 1] + RACK_OUTRO / 2);
    expect(mid).toBeGreaterThan(COUNT);
    expect(mid).toBeLessThan(COUNT + 1);
    expect(rackPlace(stops, stops[COUNT - 1] + RACK_OUTRO)).toBeCloseTo(COUNT + 1, 9);
    expect(rackPlace(stops, 99)).toBe(COUNT + 1);
  });
  it('never goes backwards as y grows', () => {
    let last = -Infinity;
    for (const y of sweep(-0.1, rackLength(COUNT) + 0.3, 3000)) {
      const p = rackPlace(stops, y);
      expect(p).toBeGreaterThanOrEqual(last);
      last = p;
    }
  });
});

describe('rackY', () => {
  it('inverts rackPlace', () => {
    for (const y of sweep(0, rackLength(COUNT), 2000)) {
      expect(Math.abs(rackY(stops, rackPlace(stops, y)) - y)).toBeLessThan(1e-9);
    }
  });
  it('is 0 at the top and clamps past the end', () => {
    expect(rackY(stops, -1)).toBe(0);
    expect(rackY(stops, -5)).toBe(0);
    expect(rackY(stops, COUNT + 5)).toBeCloseTo(rackLength(COUNT), 9);
  });
});

describe('rackTurns', () => {
  const turns = rackTurns(COUNT);
  it('gives the first request half a turn, then less and less from the second on', () => {
    expect(turns).toHaveLength(COUNT);
    expect(turns[0]).toBe(0.5);
    for (let k = 2; k < COUNT; k++) expect(turns[k]).toBeLessThan(turns[k - 1]);
    for (const t of turns) expect(t).toBeGreaterThan(0);
  });
  it('adds up, with the 0.14 left after the last cut, to exactly 4 turns for sixteen', () => {
    expect(turns.reduce((a, b) => a + b, 0) + 0.14).toBeCloseTo(4, 9);
  });
});

describe('the turn of the head along the scroll', () => {
  it('is 0 at rest, and a whole number (4) by the end of the outro and after', () => {
    expect(turnAt(0)).toBe(0);
    expect(turnAt(-1)).toBe(0);
    expect(turnAt(rackLength(COUNT))).toBeCloseTo(4, 9);
    expect(turnAt(rackLength(COUNT) + 2)).toBeCloseTo(4, 9);
    expect(rackFrame(COUNT + 1, COUNT).turn).toBeCloseTo(4, 9);
  });
  it('gathers pace from rest before the first stop: 0.5 * (y / stop) ** 2', () => {
    for (const y of [0.1, 0.3, 0.6]) expect(turnAt(y)).toBeCloseTo(0.5 * (y / stops[0]) ** 2, 9);
    expect(turnAt(stops[0])).toBeCloseTo(0.5, 9);
  });
  it('turns at one constant rate, a turn per TURN_SCREENS, from the first stop to the last', () => {
    for (const [a, b] of [[stops[0], last], [stops[0], stops[3]], [stops[4], stops[11]], [stops[10], last], [stops[0] + 0.01, stops[0] + 0.02]]) {
      expect((turnAt(b) - turnAt(a)) / (b - a)).toBeCloseTo(1 / TURN_SCREENS, 6);
    }
    for (const y of sweep(stops[0], last - 0.01, 400)) expect((turnAt(y + 0.01) - turnAt(y)) / 0.01).toBeCloseTo(1 / TURN_SCREENS, 6);
  });
  it('is continuous and strictly forwards across the whole rack, ending exactly on 4', () => {
    let prev = turnAt(0);
    for (const y of sweep(0, rackLength(COUNT), 20000).slice(1)) {
      const turn = turnAt(y);
      expect(turn).toBeGreaterThan(prev);
      expect(turn - prev).toBeLessThan(0.005); // no jump
      prev = turn;
    }
    expect(prev).toBeCloseTo(4, 9);
  });
  it('has no jump in rate at the first stop or at the last', () => {
    const h = 1e-3;
    const slope = (a: number, b: number) => (turnAt(b) - turnAt(a)) / (b - a);
    for (const at of [stops[0], last]) {
      const before = slope(at - h, at), after = slope(at, at + h);
      expect(Math.abs(after - before) / before).toBeLessThan(0.03);
    }
  });
  it('turns each request by its own share up to its cut', () => {
    const turns = rackTurns(COUNT);
    let total = 0;
    stops.forEach((s, k) => { total += turns[k]; expect(turnAt(s)).toBeCloseTo(total, 9); });
  });
});

describe('rackFrame', () => {
  const frame = (p: number) => rackFrame(p, COUNT);

  it('in the intro the box rises from 0 to 1 and nothing else has begun', () => {
    expect(frame(-1).rise).toBe(0);
    expect(frame(-1).turn).toBe(0);
    expect(frame(-0.001).rise).toBe(1);
    let prev = -1;
    for (const p of sweep(-1, -0.0001, 100)) {
      const f = frame(p);
      expect(f.rise).toBeGreaterThanOrEqual(prev);
      prev = f.rise;
      expect(f).toMatchObject({ take: -1, typed: 0, pressing: false, top: 0, named: 0 });
      expect(f.turn).toBeLessThan(0.03); // the head has barely begun to turn
    }
  });

  it('types the request to the end sooner for later requests', () => {
    const doneAt = (k: number) => sweep(0, 0.999, 999).find((u) => frame(k + u).typed >= 1)!;
    expect(doneAt(0)).toBeCloseTo(0.54, 2);
    expect(doneAt(15)).toBeCloseTo(0.15, 2);
    for (let k = 0; k < COUNT; k++) expect(doneAt(k)).toBeCloseTo(Math.max(0.15, 0.54 - 0.035 * k), 2);
    for (let k = 1; k < COUNT; k++) expect(doneAt(k)).toBeLessThanOrEqual(doneAt(k - 1) + 1e-9);
  });

  it('types, holds the finished line whole, and clears it when the next request begins', () => {
    for (const k of [0, 1, 3, 8, 15]) {
      expect(frame(k).typed).toBe(0);
      expect(frame(k).take).toBe(k);
      let prev = 0, full = false;
      for (const u of sweep(0, 0.9999, 2000)) {
        const f = frame(k + u);
        expect(f.take).toBe(k);
        expect(f.named).toBe(k);
        if (f.typed >= 1) full = true;
        if (!full) { expect(f.typed).toBeGreaterThanOrEqual(prev); prev = f.typed; }
        if (full) expect(f.typed).toBe(1); // whole right up to the next integer, through its own wipe
      }
      expect(full).toBe(true);
      expect(frame(k + 0.9999).typed).toBe(1);
      const next = frame(k + 1);
      expect(next.typed).toBe(0);
      expect(next.take).toBe(k + 1 < COUNT ? k + 1 : -1);
    }
  });

  it('cuts come on at their stop: at place k + 1 the cut is on top, half wiped and named', () => {
    for (let k = 0; k < COUNT; k++) {
      expect(frame(k + 1)).toMatchObject({ top: k + 1, named: k + 1 });
      expect(frame(k + 1).wipe).toBeCloseTo(0.5, 9);
      expect(rackFrame(rackPlace(stops, stops[k]), COUNT).wipe).toBeCloseTo(0.5, 9);
      const justBefore = frame(k + 1 - 1e-4);
      expect(justBefore.top).toBe(k + 1);
      expect(justBefore.named).toBe(k);
      expect(justBefore.wipe).toBeLessThan(0.5);
      expect(justBefore.wipe).toBeGreaterThan(0);
      const justAfter = frame(k + 1 + 1e-4);
      expect(justAfter.named).toBe(k + 1);
      expect(justAfter.wipe).toBeGreaterThan(0.5);
    }
  });

  it('wipes never overlap: when the cut on top steps up, the one before has finished', () => {
    let prev = frame(0);
    for (const p of sweep(0, COUNT + 1, 40000).slice(1)) {
      const f = frame(p);
      expect(f.top).toBeGreaterThanOrEqual(prev.top);
      expect(f.top - prev.top).toBeLessThanOrEqual(1);
      if (f.top > prev.top) expect(prev.wipe).toBe(1);
      if (f.top === prev.top) expect(f.wipe).toBeGreaterThanOrEqual(prev.wipe - 1e-12);
      expect(f.wipe).toBeGreaterThanOrEqual(0);
      expect(f.wipe).toBeLessThanOrEqual(1);
      prev = f;
    }
  });

  it('presses the button only in a short window that ends where the request\'s own wipe begins', () => {
    const turns = rackTurns(COUNT);
    for (const k of [0, 2, 8, 15]) {
      const ps = sweep(k, k + 1, 20000);
      const pressed = ps.filter((p) => frame(p).pressing);
      expect(pressed.length).toBeGreaterThan(0);
      // It is contiguous...
      const idx = pressed.map((p) => ps.indexOf(p));
      expect(idx[idx.length - 1] - idx[0] + 1).toBe(idx.length);
      // ...short (a twentieth of a turn at most, a fifth of the request's turn)...
      const span = frame(pressed[pressed.length - 1]).turn - frame(pressed[0]).turn;
      expect(span).toBeLessThanOrEqual(Math.min(0.05, 0.2 * turns[k]) + 1e-3);
      // ...before the wipe has begun, and the wipe begins right after it.
      for (const p of pressed) expect(frame(p).wipe === 1 || frame(p).top === k).toBe(true);
      const after = frame(ps[idx[idx.length - 1] + 1]);
      expect(after.pressing).toBe(false);
      expect(after.top === k + 1 || ps[idx[idx.length - 1] + 1] >= k + 1).toBe(true);
      expect(frame(ps[idx[0] - 1]).pressing).toBe(false);
      // Not pressing while it is being typed.
      expect(frame(k + 0.01).pressing).toBe(false);
    }
  });

  it('at the end rests on the last cut with nothing in the box, facing forward', () => {
    expect(frame(COUNT + 1)).toMatchObject({ rise: 1, take: -1, typed: 0, pressing: false, top: COUNT, named: COUNT, wipe: 1 });
    expect(frame(COUNT + 1).turn).toBeCloseTo(4, 9);
    expect(frame(COUNT + 0.5)).toMatchObject({ take: -1, typed: 0, pressing: false, top: COUNT, named: COUNT, wipe: 1 });
  });
});

describe('follow', () => {
  const REST: Pace = { at: 0, speed: 0 };
  /** Chase a target given as a function of time, returning every pace on the way. */
  const chase = (from: Pace, target: (t: number) => number, seconds: number, dt = 1 / 60) => {
    const out: Pace[] = [from];
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) out.push(follow(out[i], target((i + 1) * dt), dt));
    return out;
  };

  it('settles a steady scroll to a lag of about 0.08 s behind it', () => {
    const path = chase(REST, (t) => t, 3); // 1 screen a second
    const end = path[path.length - 1];
    expect(3 - end.at).toBeGreaterThan(0.08 * 0.85);
    expect(3 - end.at).toBeLessThan(0.08 * 1.15);
    expect(end.speed).toBeCloseTo(1, 1);
  });

  it('closes a 3-screen jump to within 1% in half a second, with no cap on speed', () => {
    const path = chase(REST, () => 3, 0.5);
    expect(3 - path[path.length - 1].at).toBeLessThan(0.03);
    expect(Math.max(...path.map((p) => p.speed))).toBeGreaterThan(5);
  });

  it('never passes the target, in either direction', () => {
    const up = chase(REST, () => 0.6, 5);
    up.forEach((p, i) => { expect(p.at).toBeLessThanOrEqual(0.6 + 1e-12); if (i) expect(p.at).toBeGreaterThanOrEqual(up[i - 1].at - 1e-12); });
    const down = chase({ at: 0.9, speed: 0 }, () => 0.3, 5);
    down.forEach((p, i) => { expect(p.at).toBeGreaterThanOrEqual(0.3 - 1e-12); if (i) expect(p.at).toBeLessThanOrEqual(down[i - 1].at + 1e-12); });
    // Even coming in fast, a target that stops short is not overshot.
    const fast = chase({ at: 0, speed: 20 }, () => 0.2, 3);
    fast.forEach((p) => expect(p.at).toBeLessThanOrEqual(0.2 + 1e-12));
  });

  it('gives the same result at 30, 60 and 120 frames a second to within a couple of percent', () => {
    const at = (dt: number) => chase(REST, (t) => 2 * t, 1, dt).pop()!.at;
    const [a, b, c] = [at(1 / 30), at(1 / 60), at(1 / 120)];
    expect(Math.abs(a - c) / c).toBeLessThan(0.02);
    expect(Math.abs(b - c) / c).toBeLessThan(0.02);
    const jump = (dt: number) => chase(REST, () => 3, 0.2, dt).pop()!.at;
    expect(Math.abs(jump(1 / 30) - jump(1 / 120)) / jump(1 / 120)).toBeLessThan(0.02);
  });

  it('reaches a fixed target and stops there', () => {
    let pace: Pace = { at: 0, speed: 0 };
    for (let i = 0; i < 1000 && !(pace.at === 3 && pace.speed === 0); i++) pace = follow(pace, 3, 1 / 60);
    expect(pace).toEqual({ at: 3, speed: 0 });
  });

  it('does nothing for a zero or negative frame time', () => {
    const pace: Pace = { at: 1.5, speed: 0.4 };
    expect(follow(pace, 5, 0)).toBe(pace);
    expect(follow(pace, 5, -0.1)).toBe(pace);
  });
});

describe('autoScroll', () => {
  const end = rackLength(COUNT);
  const SPEED = 0.36, HOLD = 2.4;
  const lap = end / SPEED + HOLD;
  it('starts at 0 and never goes backwards within a lap', () => {
    expect(autoScroll(0, COUNT)).toBe(0);
    let prev = 0;
    for (let t = 0; t < lap; t += 0.05) {
      const y = autoScroll(t, COUNT);
      expect(y).toBeGreaterThanOrEqual(prev);
      prev = y;
    }
  });
  it('runs at 0.36 screens a second to the end of the outro, holds there, then wraps to the start', () => {
    expect(autoScroll(1, COUNT)).toBeCloseTo(SPEED, 9);
    expect(autoScroll(end / SPEED, COUNT)).toBeCloseTo(end, 9);
    expect(autoScroll(end / SPEED + 1, COUNT)).toBeCloseTo(end, 9);
    expect(autoScroll(lap - 0.01, COUNT)).toBeCloseTo(end, 9);
    expect(autoScroll(lap, COUNT)).toBeCloseTo(0, 9);
    expect(autoScroll(lap + 1, COUNT)).toBeCloseTo(SPEED, 9);
  });
});

describe('clipTimeAt', () => {
  it('maps a turn to the moment in a clip: 0 at 0, 1 at 1, strictly increasing, and shifted whole turns add whole turns', () => {
    expect(clipTimeAt(0)).toBe(0);
    expect(clipTimeAt(1)).toBeCloseTo(1, 9);
    let last = -1;
    for (const a of sweep(0, 3, 3000)) { const v = clipTimeAt(a); expect(v).toBeGreaterThan(last); last = v; }
    for (const a of [0.07, 0.3, 0.77]) { expect(clipTimeAt(2 + a)).toBeCloseTo(2 + clipTimeAt(a), 9); expect(clipTimeAt(1 + a)).toBeCloseTo(1 + clipTimeAt(a), 9); }
  });
  it('is symmetric about the back of the head and slow at the front', () => {
    expect(Math.abs(clipTimeAt(0.5) - 0.5)).toBeLessThan(0.01);
    expect(clipTimeAt(0.1)).toBeGreaterThan(0.2); // the clips are slow past the face, so much of the clip is spent early
    expect(clipTimeAt(0.9)).toBeLessThan(0.8);
  });
});

describe.each(['spin', 'sway'] as const)('the held motion: %s', (motion: ReelMotion) => {
  const N = 24;
  const held = rackStops(N, motion);
  const outro = rackOutro(motion);
  const frameAtY = (y: number) => rackFrame(rackPlace(held, y, outro), N, motion);
  const gaps = held.map((v, k) => v - (k ? held[k - 1] : RACK_INTRO));

  it('has a good even pull for the first third of the cuts, then closer and closer, never under 0.12', () => {
    expect(held).toHaveLength(N);
    expect(held[0]).toBeCloseTo(RACK_INTRO + 0.36, 9);
    for (let k = 0; k < 8; k++) expect(gaps[k]).toBeCloseTo(0.36, 9);
    expect(gaps[8]).toBeCloseTo(0.36 * 0.9, 9);
    for (let k = 9; k < N; k++) expect(gaps[k]).toBeLessThanOrEqual(gaps[k - 1] + 1e-12);
    for (const g of gaps) expect(g).toBeGreaterThanOrEqual(0.12 - 1e-12);
    expect(gaps[N - 1]).toBeCloseTo(0.12, 9);
  });

  it('is rackLength = last stop + 1.1, and rackPlace and rackY round-trip with that outro', () => {
    expect(outro).toBe(1.1);
    expect(rackLength(N, motion)).toBeCloseTo(held[N - 1] + 1.1, 9);
    for (const y of sweep(0, rackLength(N, motion), 1500)) expect(Math.abs(rackY(held, rackPlace(held, y, outro), outro) - y)).toBeLessThan(1e-9);
    expect(rackPlace(held, held[N - 1] + 1.1, outro)).toBeCloseTo(N + 1, 9);
  });

  it('wipes the new cut half on at its stop, and has the cut named', () => {
    for (let k = 0; k < N; k++) {
      const f = rackFrame(rackPlace(held, held[k], outro), N, motion);
      expect(f.named).toBe(k + 1);
      expect(f.wipe).toBeCloseTo(0.5, 6);
    }
  });

  it('is at the front and still between changes: top is the named cut and the wipe is whole', () => {
    for (const k of [0, 5, 12, 22]) {
      const y = (held[k] + held[k + 1]) / 2 ;
      const f = frameAtY(y);
      expect(f.top).toBe(f.named);
      expect(f.wipe).toBe(1);
    }
  });

  it('types the request whole before its change begins, and presses only around the start of the change', () => {
    for (const k of [0, 3, 12, 23]) {
      const from = k ? held[k - 1] : RACK_INTRO;
      const ys = sweep(from + 1e-6, held[k] + 0.3, 3000);
      const changing = ys.findIndex((y) => { const f = frameAtY(y); return f.take === k && f.top === k + 1; });
      expect(changing, `cut ${k} changes`).toBeGreaterThan(0);
      expect(frameAtY(ys[changing - 1]).typed).toBe(1);
      const pressed = ys.filter((y) => { const f = frameAtY(y); return f.pressing && f.take === k; });
      expect(pressed.length).toBeGreaterThan(0);
      for (const y of pressed) { expect(y).toBeGreaterThan(held[k] - 0.2); expect(y).toBeLessThanOrEqual(held[k] + 1e-9); }
    }
  });

  it('is the finale: 0 until the last cut has settled, rising to 1 by the end, never falling', () => {
    expect(frameAtY(held[N - 1]).finale).toBe(0);
    expect(frameAtY(held[N - 1] + 0.1).finale).toBe(0);
    let prev = 0;
    for (const y of sweep(0, rackLength(N, motion), 3000)) { const f = frameAtY(y).finale; expect(f).toBeGreaterThanOrEqual(prev - 1e-12); prev = f; }
    const end = rackFrame(N + 1, N, motion);
    expect(end).toMatchObject({ finale: 1, top: N, wipe: 1, take: -1, named: N, typed: 0 });
    expect(frameAtY(held[N - 1] + 0.9).finale).toBe(1);
  });

  it('never has a finale on the turntable', () => {
    for (const p of sweep(-1, 17, 400)) expect(rackFrame(p, 16).finale).toBe(0);
    expect(rackOutro('turntable')).toBe(RACK_OUTRO);
  });
});

describe('the spin', () => {
  const N = 24;
  const held = rackStops(N, 'spin');
  const turnAtY = (y: number) => rackFrame(rackPlace(held, y, 1.1), N, 'spin').turn;

  it('rests at whole turns between changes, to within its rock of 0.012', () => {
    for (let k = 0; k < N - 1; k++) {
      const y = (held[k] + held[k + 1]) / 2;
      const t = turnAtY(y);
      expect(Math.abs(t - Math.round(t))).toBeLessThanOrEqual(0.0121);
      expect(Math.round(t)).toBe(k + 1);
    }
  });

  it('whips exactly one turn round across each change, from the front to the front', () => {
    for (const k of [0, 4, 11, 23]) {
      const gapK = held[k] - (k ? held[k - 1] : RACK_INTRO), gapNext = k < N - 1 ? held[k + 1] - held[k] : gapK;
      const d = 0.45 * Math.min(gapK, gapNext); // outside this change, inside the quiet either side
      const before = turnAtY(held[k] - d), after = turnAtY(held[k] + d);
      expect(after - before).toBeGreaterThan(1 - 0.03);
      expect(after - before).toBeLessThan(1 + 0.03);
      expect(turnAtY(held[k])).toBeGreaterThan(k + 0.3); // half way through at its stop
      expect(turnAtY(held[k])).toBeLessThan(k + 0.7);
    }
  });

  it('comes to rest exactly on a whole number, facing front, at the end', () => {
    expect(rackFrame(N + 1, N, 'spin').turn).toBeCloseTo(N, 9);
  });
});

describe('the sway', () => {
  it('never turns more than 0.045 of a turn either way, and rests at 0 at the end', () => {
    const N = 24, held = rackStops(N, 'sway');
    for (const y of sweep(0, rackLength(N, 'sway'), 4000)) expect(Math.abs(rackFrame(rackPlace(held, y, 1.1), N, 'sway').turn)).toBeLessThanOrEqual(0.045 + 1e-9);
    expect(rackFrame(N + 1, N, 'sway').turn).toBe(0);
  });
});

describe('autoScroll with a motion', () => {
  it('laps in length / 0.36 plus 6 s of hold for the held motions, and 2.4 s on the turntable', () => {
    for (const [motion, hold] of [['steady', 6], ['spin', 6], ['sway', 6], ['turntable', 2.4]] as const) {
      const end = rackLength(24, motion);
      const lap = end / 0.36 + hold;
      expect(autoScroll(end / 0.36, 24, motion)).toBeCloseTo(end, 9);
      expect(autoScroll(end / 0.36 + hold - 0.01, 24, motion)).toBeCloseTo(end, 9);
      expect(autoScroll(lap, 24, motion)).toBeCloseTo(0, 9);
      expect(autoScroll(lap + 1, 24, motion)).toBeCloseTo(0.36, 9);
    }
  });
});

describe('the steady motion', () => {
  const N = 24, st = rackStops(N, 'steady'), out = rackOutro('steady'), end = rackLength(N, 'steady');
  const frameAt = (place: number) => rackFrame(place, N, 'steady');
  const places = sweep(-1, N + 1, 960);
  const gaps = st.map((s, i) => s - (i ? st[i - 1] : RACK_INTRO));

  it('turns by the clock: one turn takes 2.4 s, and 6 s for the finale', () => {
    expect(STEADY_TURN).toBe(2.4);
    expect(STEADY_FINALE_TURN).toBe(6);
  });

  it('has one strictly increasing stop per request, the first after the intro and a longer gap than any other, the next four 0.5 apart', () => {
    expect(st).toHaveLength(N);
    expect(st[0]).toBeGreaterThan(RACK_INTRO + 0.5);
    expect(gaps[0]).toBeGreaterThan(gaps[1]);
    st.forEach((s, i) => { if (i) expect(s).toBeGreaterThan(st[i - 1]); });
    for (let i = 1; i <= 4; i++) expect(gaps[i]).toBeCloseTo(0.5, 9);
    expect(rackStops(0, 'steady')).toEqual([]);
  });

  it('has the first gap largest, gaps that never grow and never fall under 0.1, quickening by 0.86 a cut', () => {
    expect(gaps[0]).toBe(Math.max(...gaps));
    for (let i = 1; i < N; i++) {
      expect(gaps[i]).toBeLessThanOrEqual(gaps[i - 1] + 1e-12);
      expect(gaps[i]).toBeGreaterThanOrEqual(0.1 - 1e-12);
    }
    expect(gaps[5]).toBeCloseTo(0.5 * 0.86, 9);
    expect(gaps[6]).toBeCloseTo(gaps[5] * 0.86, 9);
    expect(gaps[N - 1]).toBeCloseTo(0.1, 9);
  });

  it('is about 7 to 8 screens long for 24 cuts, the last stop plus the held outro of 1.1', () => {
    expect(out).toBe(1.1);
    expect(end).toBeCloseTo(st[N - 1] + 1.1, 9);
    expect(end).toBeGreaterThan(6);
    expect(end).toBeLessThan(9);
  });

  it('never turns the head by the scroll: turn is 0 at every place', () => {
    for (const place of places) expect(frameAt(place).turn).toBe(0);
  });

  it('has a cut on, whole, from its stop: top is named and wipe is 1 everywhere', () => {
    for (const place of places) {
      const f = frameAt(place);
      expect(f.top).toBe(f.named);
      expect(f.wipe).toBe(1);
    }
    expect(frameAt(-1)).toMatchObject({ top: 0, named: 0, take: -1, typed: 0, pressing: false });
    // Just before a stop the old cut is on; at the stop the new one is, whole.
    for (const k of [0, 1, 7, 23]) {
      expect(frameAt(k + 0.999).top).toBe(k);
      expect(frameAt(k + 1).top).toBe(k + 1);
      expect(frameAt(k + 1).wipe).toBe(1);
    }
    expect(frameAt(N + 1)).toMatchObject({ top: N, named: N, take: -1 });
  });

  it('raises the box over the first screens, then holds it up', () => {
    expect(frameAt(-1).rise).toBe(0);
    expect(frameAt(0).rise).toBe(1);
    for (const place of places.filter((p) => p >= 0)) expect(frameAt(place).rise).toBe(1);
  });

  it('types a request by 0.6 of its share: part-way before, whole from there to its stop', () => {
    for (const k of [0, 5, 23]) {
      expect(frameAt(k).typed).toBe(0);
      expect(frameAt(k + 0.3).typed).toBeCloseTo(0.5, 9);
      expect(frameAt(k + 0.6001).typed).toBe(1);
      expect(frameAt(k + 0.95).typed).toBe(1);
    }
    expect(frameAt(N).typed).toBe(0);
  });

  it('has a request fully typed before it is sent', () => {
    for (const place of places) {
      const f = frameAt(place);
      if (f.pressing) expect(f.typed).toBe(1);
    }
  });

  it('presses send only late in a share: from 0.84 of it, never earlier, never after the last cut', () => {
    for (const k of [0, 6, 23]) {
      expect(frameAt(k + 0.83).pressing).toBe(false);
      expect(frameAt(k + 0.8401).pressing).toBe(true);
      expect(frameAt(k + 0.99).pressing).toBe(true);
    }
    for (const place of places) {
      const f = frameAt(place);
      if (f.pressing) expect(place - Math.floor(place)).toBeGreaterThanOrEqual(0.84 - 1e-9);
    }
    for (const place of places.filter((p) => p >= N)) expect(frameAt(place).pressing).toBe(false);
  });

  it('is 0 in finale through the rack, reaches 1 inside the outro, and only ever rises', () => {
    const last = st[N - 1];
    for (const place of places.filter((p) => p < N)) expect(frameAt(place).finale).toBe(0);
    expect(frameAt(N).finale).toBe(0);
    // Starts 0.15 screens after the last stop, over 0.3 screens.
    expect(frameAt(N + 0.1 / out).finale).toBe(0);
    expect(frameAt(N + 0.2 / out).finale).toBeGreaterThan(0);
    expect(frameAt(N + 0.2 / out).finale).toBeLessThan(1);
    expect(frameAt(N + (0.15 + 0.3 + 0.01) / out).finale).toBe(1);
    expect(frameAt(N + 1).finale).toBe(1);
    expect(rackY(st, N + (0.15 + 0.3) / out, out)).toBeCloseTo(last + 0.45, 9);
    let before = 0;
    for (const place of sweep(N, N + 1, 400)) {
      const f = frameAt(place).finale;
      expect(f).toBeGreaterThanOrEqual(before - 1e-12);
      expect(f).toBeLessThanOrEqual(1);
      before = f;
    }
  });

  it('has `after` 0 until the finale ramp (0.3 screens) is done, then rising to 1 at the end of the section, never falling', () => {
    const last = st[N - 1], rampEnd = last + 0.15 + 0.3;
    for (const place of places.filter((p) => p < N)) expect(frameAt(place).after).toBe(0);
    for (const place of sweep(N, N + 1, 400)) {
      const f = frameAt(place);
      if (rackY(st, place, out) <= rampEnd) expect(f.after).toBe(0);
      if (f.finale < 1) expect(f.after).toBe(0);
    }
    expect(frameAt(N + (0.45 + 0.001) / out).after).toBeGreaterThan(0);
    expect(frameAt(N + 1).after).toBe(1);
    expect(end - rampEnd).toBeGreaterThan(0.5); // a real stretch of scrolling is left for it
    expect(frameAt(N + (rackY(st, N + 1, out) - 0.05 - last) / out).after).toBeGreaterThan(0.9);
    let before = 0;
    for (const place of places) {
      const a = frameAt(place).after;
      expect(a).toBeGreaterThanOrEqual(before - 1e-12);
      expect(a).toBeLessThanOrEqual(1);
      before = a;
    }
  });

  it('round-trips rackY and rackPlace with the held outro', () => {
    for (const y of sweep(0, end, 800)) expect(rackY(st, rackPlace(st, y, out), out)).toBeCloseTo(y, 9);
    for (const place of sweep(-1, N + 1, 400)) expect(rackPlace(st, rackY(st, place, out), out)).toBeCloseTo(place, 9);
  });
});

describe('`after`, the stretch of the section once the finale is in', () => {
  it('is 0 on the turntable throughout, and for every motion before the first request', () => {
    for (const place of sweep(-1, 25, 500)) expect(rackFrame(place, 24, 'turntable').after).toBe(0);
    for (const motion of ['steady', 'spin', 'sway', 'turntable'] as const) expect(rackFrame(-1, 24, motion).after).toBe(0);
  });

  it('is 0 while the finale is not fully in, monotonic, and 1 at the end, for the held motions', () => {
    for (const motion of ['spin', 'sway'] as const) {
      const n = 24, held = rackStops(n, motion), outro = rackOutro(motion);
      let before = 0;
      for (const place of sweep(-1, n + 1, 1200)) {
        const f = rackFrame(place, n, motion);
        if (f.finale < 1) expect(f.after, `${motion} at ${place}`).toBe(0);
        expect(f.after).toBeGreaterThanOrEqual(before - 1e-12);
        before = f.after;
      }
      expect(rackFrame(n + 1, n, motion).after).toBe(1);
      expect(rackFrame(n + 1, n, motion).finale).toBe(1);
      expect(rackY(held, n + 1, outro)).toBeCloseTo(rackLength(n, motion), 9);
    }
  });
});

describe('clipAngleAt', () => {
  it('is 0 at 0 and 1 at 1, and clamps outside', () => {
    expect(clipAngleAt(0)).toBe(0);
    expect(clipAngleAt(1)).toBeCloseTo(1, 9);
    expect(clipAngleAt(-0.5)).toBe(0);
    expect(clipAngleAt(2)).toBeCloseTo(1, 9);
  });
  it('only ever rises with the moment in the clip', () => {
    let before = 0;
    for (const time of sweep(0, 1, 2000)) {
      const angle = clipAngleAt(time);
      expect(angle).toBeGreaterThanOrEqual(before - 1e-12);
      before = angle;
    }
  });
  it('undoes clipTimeAt: clipAngleAt(clipTimeAt(a)) is a, for a from 0 to 1', () => {
    for (const a of sweep(0, 1, 200)) expect(clipAngleAt(clipTimeAt(a))).toBeCloseTo(a, 2);
  });

  // The head's speed through a clip, in turns per clip, over a short stretch of it.
  const speedAt = (time: number, span = 0.005) => (clipAngleAt(Math.min(1, time + span)) - clipAngleAt(Math.max(0, time - span))) / (Math.min(1, time + span) - Math.max(0, time - span));
  it('never stops at the face: the head is slowest there, and still a good part of its mean speed', () => {
    const speeds = sweep(0, 1, 400).map((time) => speedAt(time));
    const slowest = Math.min(...speeds);
    expect(speedAt(0)).toBeCloseTo(slowest, 2);
    expect(speedAt(1)).toBeCloseTo(slowest, 2);
    expect(slowest).toBeGreaterThan(0.35); // of a mean speed of 1: a 1.2 s turn passes the face at over 100 degrees a second
    expect(Math.max(...speeds) / slowest).toBeLessThan(6);
  });
  it('goes past the face in slow motion, at a steady pace: level over the tenth of the clip either side of it', () => {
    const face = speedAt(0);
    for (const time of [0.02, 0.05, 0.08, 0.1, 0.9, 0.92, 0.95, 0.98]) expect(speedAt(time) / face).toBeLessThan(1.06);
  });
  it('takes the half of the turn that faces the visitor 15% slower than the curve alone would, and the far side of the back as the curve has it', () => {
    // The curve alone (speed 1 + 4·sin^4 over its own time): how long it spends on each part of the turn.
    const steps = 20000;
    const speed = Array.from({ length: steps }, (_, k) => 1 + 4 * Math.sin((Math.PI * (k + 0.5)) / steps) ** 4);
    const whole = speed.reduce((sum, v) => sum + v, 0);
    let turned = 0, front = 0, far = 0; // steps spent within a quarter turn of the face, and beyond three eighths
    for (const v of speed) {
      const angle = (turned + v / 2) / whole;
      const off = Math.min(angle, 1 - angle);
      if (off < 0.25) front += 1; else if (off > 0.375) far += 1;
      turned += v;
    }
    // The clips, in the same unit: a clip is longer than the curve by what the slower front adds.
    const clipFront = 2 * clipTimeAt(0.25);
    const clipFar = clipTimeAt(0.625) - clipTimeAt(0.375);
    const longer = (clipFront / clipFar) / ((front / 0.85) / far);
    expect(longer).toBeCloseTo(1, 2);
    // Which makes a turn of 82 frames out of the curve's 72 (1.2 s), to within half a frame.
    const length = 72 * ((front / steps) / clipFront) / 0.85;
    expect(Math.abs(length - 82)).toBeLessThan(0.5);
  });
  it('is quickest round the back of the head, and changes speed smoothly all the way (no sudden turn in the curve)', () => {
    const speeds = sweep(0, 1, 400).map((time) => speedAt(time));
    expect(speedAt(0.5)).toBeCloseTo(Math.max(...speeds), 2);
    // From one moment to the next the speed never changes by more than a small share of its range.
    const range = Math.max(...speeds) - Math.min(...speeds);
    for (let k = 1; k < speeds.length; k++) expect(Math.abs(speeds[k] - speeds[k - 1])).toBeLessThan(range * 0.02);
  });
});
