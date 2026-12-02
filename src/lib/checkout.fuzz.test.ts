// @vitest-environment jsdom
// Fuzzing checkout start: whatever the checkout API answers (a session URL, no URL, a non-string
// URL, an error body, HTML, an empty body), startCheckout sends exactly one request with the plan
// and return path it was given (no body when it was given neither), tracks the event once, and
// either redirects to the URL it got or returns null without redirecting. Seeded: a failure names
// its seed; replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { trackMock } = vi.hoisted(() => ({ trackMock: vi.fn() }));
vi.mock('./analytics/analytics', () => ({ track: trackMock }));

import { startCheckout } from './checkout';
import { fuzzRuns, fuzzSeed, rng } from '../../test/fuzz';

beforeEach(() => {
  trackMock.mockReset();
  Object.defineProperty(window, 'location', { value: { href: '' }, writable: true, configurable: true });
});

describe('startCheckout (fuzz)', () => {
  it('one request with what it was given; redirects to a returned URL, else null and no redirect', async () => {
    const seed = fuzzSeed();
    const bodies = ['{"url":"https://checkout.stripe.com/c/pay/cs_1"}', '{"url":""}', '{}', '{"error":"Unauthorized"}', '<html>502</html>', '', '[]', '"https://x"', '42',
      '{"url":null}', '{"url":"/pricing?canceled=1"}'];
    for (let run = 0; run < fuzzRuns(200); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      trackMock.mockReset();
      window.location.href = '';
      const plan = r.pick([undefined, 'starter', 'popular', 'pro', '', 'x"y']);
      const returnUrl = r.pick([undefined, '/studio/abc', '', '//evil.com', '/a?b=c&d=é']);
      const source = r.pick(['pricing_popup', 'out_of_credits', '']);
      const body = r.pick(bodies);
      const fetchMock = vi.fn(async () => new Response(body, { status: r.pick([200, 200, 400, 401, 500]) }));
      vi.stubGlobal('fetch', fetchMock);
      const got = await startCheckout({ plan, returnUrl, source });
      expect(fetchMock, label).toHaveBeenCalledTimes(1);
      const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
      if (plan == null && returnUrl == null) expect(init.body, label).toBeUndefined();
      else expect(JSON.parse(init.body as string), label).toEqual(JSON.parse(JSON.stringify({ plan, returnUrl })));
      expect(trackMock, label).toHaveBeenCalledTimes(1);
      expect(trackMock, label).toHaveBeenCalledWith('checkout_started', { plan: plan ?? 'popular', source });
      let parsed: unknown;
      try { parsed = JSON.parse(body); } catch { parsed = {}; }
      const url = (parsed as { url?: unknown })?.url;
      if (url) { expect(got, label).toBe(url); expect(window.location.href, label).toBe(url); }
      else { expect(got, `${label}: body ${body}`).toBeNull(); expect(window.location.href, label).toBe(''); }
    }
    vi.unstubAllGlobals();
  });

  // KNOWN BUG (reported, not fixed here): `const { url } = await res.json().catch(() => ({}))`
  // destructures null when the body is the JSON literal null, which throws a TypeError out of
  // startCheckout instead of returning null like every other body without a URL.
  it.fails('KNOWN BUG: a response body of `null` throws instead of returning null', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('null')));
    await expect(startCheckout({ source: 'x' })).resolves.toBeNull();
    vi.unstubAllGlobals();
  });
});
