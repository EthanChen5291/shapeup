// Fuzzing the admin allowlist: for any ADMIN_CLERK_IDS value (blank, stray commas and spaces,
// unicode, duplicates) and any user id, admin is granted exactly when the id is a non-empty,
// listed entry, and an empty or unset list grants nobody. Seeded: a failure names its seed;
// replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { afterEach, describe, expect, it, vi } from 'vitest';

import { getAdminAllowlist, isAdminUserId } from './adminAllowlist';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

afterEach(() => { vi.unstubAllEnvs(); });

const id = (r: Rng) => r.pick(['user_2abc', 'user_X', 'admin', '', ' ', 'user_2abc ', ' user_2abc', 'USER_2ABC', 'user_2abc​', 'u,v', '*', 'undefined', 'null', '\t', 'é']);

describe('admin allowlist (fuzz)', () => {
  it('grants exactly the listed, non-empty ids (entries trimmed), and nobody when the list is empty or unset', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const raw = r.chance(0.1) ? undefined : Array.from({ length: r.int(0, 5) }, () => id(r)).join(r.pick([',', ', ', ' ,', ',,']));
      if (raw === undefined) vi.stubEnv('ADMIN_CLERK_IDS', undefined as unknown as string);
      else vi.stubEnv('ADMIN_CLERK_IDS', raw);
      const list = getAdminAllowlist();
      expect(list.every((e) => e.length > 0 && e === e.trim() && !e.includes(',')), `${label}: ${JSON.stringify(raw)}`).toBe(true);
      const who = r.chance(0.1) ? r.pick([null, undefined]) : id(r);
      const want = !!who && (raw ?? '').split(',').map((e) => e.trim()).filter(Boolean).includes(who);
      expect(isAdminUserId(who), `${label}: ${JSON.stringify(raw)} vs ${JSON.stringify(who)}`).toBe(want);
      if (list.length === 0) expect(isAdminUserId(who), label).toBe(false);
    }
  });
});
