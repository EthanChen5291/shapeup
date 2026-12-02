// Seeded randomness for fuzz tests (unit and browser): every run is reproducible from its seed.
//
//   FUZZ_SEED=1234 npm test -- ProblemStory.fuzz     # replay one seed
//   FUZZ_RUNS=2000 npm test -- ProblemStory.fuzz     # look harder
//
// A failing run names its seed in the assertion message; set FUZZ_SEED to it to replay exactly
// that run. Without FUZZ_SEED, CI uses a fixed seed (deterministic builds) and a local run takes a
// fresh one each time (so running the suite keeps exploring).

/** mulberry32: a small, fast, seedable PRNG (uniform in [0, 1)). */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** A number in [lo, hi). */
    range: (lo: number, hi: number) => lo + (hi - lo) * next(),
    /** An integer in [lo, hi]. */
    int: (lo: number, hi: number) => Math.floor(lo + (hi - lo + 1) * next()),
    pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)],
    chance: (p: number) => next() < p,
  };
}
export type Rng = ReturnType<typeof rng>;

const envNumber = (name: string): number | undefined => {
  const raw = typeof process !== 'undefined' ? process.env[name] : undefined;
  const n = raw === undefined || raw === '' ? NaN : Number(raw);
  return Number.isFinite(n) ? n : undefined;
};

/** The base seed for this run: FUZZ_SEED; else on CI a fixed one (a red build must replay the
    same, and not come and go); else, locally, a fresh one each time, to keep exploring. Run `i`
    uses seed + i. */
export const fuzzSeed = (): number => envNumber('FUZZ_SEED') ?? (process.env.CI ? 1 : Math.floor(Math.random() * 2 ** 31));
/** How many runs: FUZZ_RUNS, or the suite's own default (kept small so `npm test` stays quick). */
export const fuzzRuns = (fallback: number): number => Math.max(1, Math.floor(envNumber('FUZZ_RUNS') ?? fallback));
