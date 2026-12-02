// Fuzzing the theme decision: the pre-paint script (THEME_INIT_SCRIPT, run before React from
// whatever localStorage holds) and resolveDark must agree for every path and stored value, the
// stored value being anything a browser can hand back (corrupt JSON, wrong types, a storage that
// throws), and the light-only pages are never dark. Seeded: a failure names its seed; replay it
// with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { DEFAULT_THEME, LIGHT_ONLY_ROUTES, SETTINGS_STORAGE_KEY, THEME_INIT_SCRIPT, resolveDark, type Theme } from './theme';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../test/fuzz';

/** Runs the inline script against a fake page; true when it put `dark` on <html>. */
function runScript(pathname: string, stored: string | null | Error, systemDark: boolean): boolean {
  const classes = new Set<string>();
  const localStorage = { getItem: (k: string) => { if (stored instanceof Error) throw stored; return k === SETTINGS_STORAGE_KEY ? stored : null; } };
  const window = { matchMedia: (q: string) => ({ matches: q === '(prefers-color-scheme: dark)' && systemDark }) };
  const document = { documentElement: { classList: { add: (c: string) => classes.add(c) } } };
  new Function('location', 'localStorage', 'window', 'document', THEME_INIT_SCRIPT)({ pathname }, localStorage, window, document);
  return classes.has('dark');
}

const THEMES: Theme[] = ['light', 'dark', 'system'];
function storedValue(r: Rng): { raw: string | null | Error; theme: Theme } {
  const theme = r.pick(THEMES);
  switch (r.int(0, 6)) {
    case 0: return { raw: null, theme: DEFAULT_THEME };
    case 1: return { raw: JSON.stringify({ theme, language: 'es' }), theme };
    case 2: return { raw: JSON.stringify({ theme: r.pick(['Dark', 'LIGHT', '', 'auto', 1, null, true, ['dark'], { v: 'dark' }]) }), theme: DEFAULT_THEME };
    case 3: return { raw: r.pick(['', '{', 'null', '[]', '"dark"', '1', 'undefined', '{"theme":"dark"', '\u0000']), theme: DEFAULT_THEME };
    case 4: return { raw: new DOMException('denied', 'SecurityError') as unknown as Error, theme: DEFAULT_THEME };
    case 5: return { raw: JSON.stringify({ other: theme }), theme: DEFAULT_THEME };
    default: { const last = r.pick(THEMES); return { raw: `{"theme":"${theme}","theme":"${last}"}`, theme: last }; } // duplicate keys: JSON.parse keeps the last
  }
}

describe('THEME_INIT_SCRIPT agrees with resolveDark (fuzz)', () => {
  it('for any path, stored settings and OS preference', () => {
    const seed = fuzzSeed();
    const paths = [...LIGHT_ONLY_ROUTES, '/dashboard', '/studio/abc', '/barber', '/privacy/', '/PRIVACY', '//', '/contact?x=1', '', '/terms/x', '/lab/fit', '/%2F'];
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const pathname = r.pick(paths);
      const systemDark = r.chance(0.5);
      const { raw, theme } = storedValue(r);
      const byScript = runScript(pathname, raw, systemDark);
      expect(byScript, `${label}: ${pathname} ${String(raw)} system=${systemDark}`).toBe(resolveDark(theme, pathname, systemDark));
      if (LIGHT_ONLY_ROUTES.has(pathname)) expect(byScript, label).toBe(false);
    }
  });
});
