// Fuzzing translation: every Spanish entry resolves and carries exactly the {placeholders} of its
// English source (so no value is lost or left raw in Spanish), interpolation fills every
// placeholder it is given, and any string missing from the dictionary falls back to its English
// (the part before `##`), in any language. Seeded: a failure names its seed; replay it with
// FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/SettingsContext', () => ({ useSettings: () => ({ language: 'es' }) }));

import { translate } from './index';
import { es } from './es';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const english = (key: string) => (key.includes('##') ? key.slice(0, key.indexOf('##')) : key);
const KEYS = Object.keys(es);

describe('the Spanish dictionary', () => {
  it('every entry resolves to a non-blank translation with exactly its source\'s placeholders', () => {
    for (const key of KEYS) {
      const value = translate('es', key);
      expect(typeof value, key).toBe('string');
      expect(value.trim().length, key).toBeGreaterThan(0);
      expect(placeholders(es[key]), `placeholders of ${JSON.stringify(key)}`).toEqual(placeholders(english(key)));
    }
  });

  it('with random values for its placeholders, every entry fills all of them in both languages', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(300); run++) {
      const r = rng(seed + run);
      const key = r.pick(KEYS);
      const vars = Object.fromEntries(placeholders(english(key)).map((p) => [p, r.chance(0.5) ? r.int(-5, 1e6) : `v${r.int(0, 999)}`]));
      for (const lang of ['es', 'en']) {
        const out = translate(lang, key, vars);
        for (const [p, v] of Object.entries(vars)) {
          expect(out.includes(`{${p}}`), `FUZZ_SEED=${seed + run}: ${lang} ${JSON.stringify(key)} left {${p}}`).toBe(false);
          expect(out.includes(String(v)), `FUZZ_SEED=${seed + run}: ${lang} ${JSON.stringify(key)} lost ${p}`).toBe(true);
        }
      }
    }
  });
});

describe('fallback for strings not in the dictionary (fuzz)', () => {
  const CHARS = [...'abcXYZ 019{}#_.!?', '##', '{n}', 'é', '\n', '😀', '\u0000'];
  const randomString = (r: Rng) => Array.from({ length: r.int(0, 25) }, () => r.pick(CHARS)).join('');

  it('returns the English (before ##) in any language, and never throws', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const s = r.chance(0.2) ? `${r.pick(KEYS)}${r.pick([' ', '.', '##x', '!'])}` : randomString(r);
      if (Object.hasOwn(es, s)) continue;
      const lang = r.pick(['es', 'en', 'fr', '', 'ES', 'es-MX']);
      expect(translate(lang, s), `${label}: ${lang} ${JSON.stringify(s)}`).toBe(english(s));
    }
  });

  // KNOWN BUG (reported, not fixed here): the dictionary is an object literal, so a source string
  // that names an Object.prototype member resolves through the prototype: translate returns a
  // function (or Object.prototype) instead of a string, and with vars it throws (no replaceAll).
  it.fails('KNOWN BUG: translate("es", "constructor") is the Object function, not the string "constructor"', () => {
    expect(translate('es', 'constructor')).toBe('constructor');
  });
  it.fails('KNOWN BUG: translate("es", "toString", vars) throws a TypeError', () => {
    expect(() => translate('es', 'toString', { n: 1 })).not.toThrow();
  });

  // KNOWN GAP (reported, not fixed here): placeholders are replaced one variable at a time, so a
  // value that itself contains a later variable's placeholder is filled in too (a user-chosen name
  // like "{n}" turns into a number).
  it.fails('KNOWN GAP: a value containing another placeholder is expanded as well', () => {
    expect(translate('en', 'Hi {name}, {n} left', { name: '{n}', n: 3 })).toBe('Hi {n}, 3 left');
  });
});
