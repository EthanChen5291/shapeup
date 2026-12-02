import { expect, test, type APIRequestContext } from '@playwright/test';
import { fuzzRuns, rng, type Rng } from '../test/fuzz';

// Fuzzing every API route the way the open internet will: no session, any method, junk bodies
// (malformed JSON, deep and huge values, prototype-pollution keys, wrong content types, binary),
// junk query strings and junk path segments. What must hold, request by request:
//   - the server never fails (no 5xx): bad input is the caller's error, 4xx;
//   - a route behind sign-in or admin never answers 2xx to a stranger, and what it answers is
//     401/403/400/405 (400 only where it checks its input before the session, e.g. /api/splat);
//   - nothing in a response gives the server away: no stack traces, file paths or secret-shaped strings;
//   - the prebake file route never serves anything for a path that climbs out of its folder;
//   - every answer comes back in time, and the server is healthy afterwards.
// No request can reach paid or outside work: every route that does any checks the session
// first (checked when this was written: src/app/api/**/route.ts all call requireSignedIn or
// requireAdmin before any work), and here there is no session.
//
//   FUZZ_RUNS=2000 npx playwright test e2e/api-fuzz.spec.ts --workers=1     # look harder
//   FUZZ_SEED=123 npx playwright test e2e/api-fuzz.spec.ts -g "FUZZ_SEED=123"   # replay

const SEED = Number(process.env.FUZZ_SEED);
const RUNS = fuzzRuns(1);
const REQUESTS = Number(process.env.FUZZ_REQUESTS ?? 160);

/** Every route, whether a stranger may get a 2xx from it, and the methods it has (from its
    route.ts; HEAD comes with GET, OPTIONS with every route: Next answers both by itself). */
const ROUTES: { path: string; open: boolean; catchAll?: boolean; methods: string[] }[] = [
  { path: '/api/health', open: true, methods: ['GET'] },
  { path: '/api/config', open: true, methods: ['GET'] },
  { path: '/api/prebake', open: true, catchAll: true, methods: ['GET'] },
  { path: '/api/account/delete', open: false, methods: ['POST'] },
  { path: '/api/admin-facelifts', open: false, methods: ['GET'] },
  { path: '/api/admin-feedback', open: false, methods: ['GET'] },
  { path: '/api/admin-refunds', open: false, methods: ['GET', 'POST'] },
  { path: '/api/admin-s3', open: false, methods: ['GET'] },
  { path: '/api/admin-s3/proxy', open: false, methods: ['GET'] },
  { path: '/api/biometric/revoke', open: false, methods: ['POST'] },
  { path: '/api/edit-job', open: false, methods: ['POST'] },
  { path: '/api/facelift', open: false, methods: ['POST'] },
  { path: '/api/facelift/warmup', open: false, methods: ['POST'] },
  { path: '/api/gemini-hair-edit', open: false, methods: ['POST'] },
  { path: '/api/img', open: false, methods: ['GET'] },
  { path: '/api/phone-bonus/claim', open: false, methods: ['POST'] },
  { path: '/api/proxy-ply', open: false, methods: ['GET'] },
  { path: '/api/refund-request', open: false, methods: ['POST'] },
  { path: '/api/save-scan', open: false, methods: ['POST'] },
  { path: '/api/splat', open: false, methods: ['GET'] },
  { path: '/api/stripe/checkout', open: false, methods: ['POST'] },
  { path: '/api/upload-edit-image', open: false, methods: ['POST'] },
  { path: '/api/upload-thumbnail', open: false, methods: ['POST'] },
];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'] as const;
/** What a stranger may be told by a route behind sign-in. */
const REFUSALS = [400, 401, 403, 404, 405, 413, 414, 415, 431];

const NASTY_STRINGS = [
  '', ' ', '\u0000', '﻿', '\uD800', '💈'.repeat(500), 'a'.repeat(100_000), '../../etc/passwd', '..%2F..%2Fetc%2Fpasswd',
  '<script>alert(1)</script>', "' OR 1=1 --", '${7*7}', '{{7*7}}', 'http://169.254.169.254/latest/meta-data/', 'file:///etc/passwd',
  'javascript:alert(1)', 'http://127.0.0.1:22', 'http://[::1]/', 'http://0x7f000001/', 'data:text/html,<b>x</b>', 'NaN', '-1', '1e309',
  'facelifts/../../secrets', 'facelifts/%2e%2e/%2e%2e/x', 'null', 'undefined', 'true', '[]', '{}',
];
function junkValue(r: Rng, depth = 0): unknown {
  const kind = r.int(0, depth > 3 ? 5 : 8);
  if (kind === 0) return r.pick(NASTY_STRINGS);
  if (kind === 1) return r.pick([0, -1, 1, 2 ** 53, -(2 ** 53), 1e308, -0, 0.1 + 0.2, Number.MAX_SAFE_INTEGER]);
  if (kind === 2) return r.chance(0.5);
  if (kind === 3) return null;
  if (kind === 4) return r.range(-1e6, 1e6);
  if (kind === 5) return Array.from({ length: r.int(0, 6) }, () => junkValue(r, depth + 1));
  const out: Record<string, unknown> = {};
  const keys = ['projectId', 'jobId', 'url', 'key', 'image', 'imageDataUrl', 'priceId', 'plan', 'phone', 'code', 'reason', 'userId', 'id', 'slug', 'amount', 'email', '__proto__', 'constructor', 'prototype', 'x'.repeat(r.int(1, 300))];
  for (let i = r.int(0, 6); i > 0; i--) out[r.pick(keys)] = junkValue(r, depth + 1);
  return out;
}
/** A body and its content type: well-formed JSON of junk, broken JSON, a form, binary, or nothing. */
function junkBody(r: Rng): { data?: string | Buffer; headers: Record<string, string> } {
  const kind = r.pick(['json', 'json', 'broken', 'form', 'binary', 'none', 'wrong-type', 'deep'] as const);
  if (kind === 'none') return { headers: {} };
  if (kind === 'json') return { data: JSON.stringify(junkValue(r)), headers: { 'content-type': 'application/json' } };
  if (kind === 'deep') { let v: unknown = 1; for (let i = r.int(100, 2000); i > 0; i--) v = [v]; return { data: JSON.stringify(v), headers: { 'content-type': 'application/json' } }; }
  if (kind === 'broken') return { data: r.pick(['{', '{"a":', '[1,2', '{"a":1,}', 'nul', '\u0000\u0001', '{"__proto__":{"admin":true}}']), headers: { 'content-type': 'application/json' } };
  if (kind === 'form') return { data: `a=${enc(junkValue(r))}&projectId=${enc(r.pick(NASTY_STRINGS))}`, headers: { 'content-type': 'application/x-www-form-urlencoded' } };
  if (kind === 'binary') return { data: Buffer.from(Array.from({ length: r.int(0, 4096) }, () => r.int(0, 255))), headers: { 'content-type': r.pick(['application/octet-stream', 'image/png', 'multipart/form-data; boundary=x']) } };
  return { data: JSON.stringify(junkValue(r)), headers: { 'content-type': r.pick(['text/plain', 'text/html', 'application/xml', 'image/jpeg', '']) } };
}
/** encodeURIComponent, for strings it refuses (a lone surrogate cannot be put in a URL at all). */
const enc = (v: unknown) => encodeURIComponent((typeof v === 'string' ? v : JSON.stringify(v) ?? 'null').toWellFormed());
function junkQuery(r: Rng): string {
  if (r.chance(0.3)) return '';
  const names = ['url', 'key', 'projectId', 'id', 'w', 'q', 'format', 'path', 'slug', 'page'];
  const parts = Array.from({ length: r.int(1, 4) }, () => `${r.pick(names)}=${enc(r.pick(NASTY_STRINGS))}`);
  return `?${parts.join('&')}`;
}
/** A path under a catch-all route: plain, deep, or climbing out with every spelling of "..". */
function junkTail(r: Rng): { tail: string; climbs: boolean } {
  const climb = ['..', '%2e%2e', '%2E%2E', '..%2f', '%2e%2e%2f', '..\\', '%c0%ae%c0%ae', '.%2e'];
  const segs = Array.from({ length: r.int(0, 6) }, () => (r.chance(0.35) ? r.pick(climb) : r.pick(['men', 'women', 'afro-ashblonde.splat', 'x', '%00', 'a'.repeat(r.int(1, 400)), '.env', 'package.json'])));
  const tail = segs.join('/');
  return { tail, climbs: segs.some((s) => climb.includes(s)) };
}

/** The dev server's own debugging, which a production build leaves out: React's server stacks
    (`at Page (about://React/Server/…)`) and frames in Next's dev runtime (`….runtime.dev.js`),
    which it adds to a page that called notFound(). Taken out before looking for leaks; any other
    frame or path still counts. */
const devOnly = (text: string) => text.replace(/\n\s+at [^\n]*(?:about:\/\/React\/|\.runtime\.dev\.js:)[^\n]*/g, '');
/** What gives a server away. */
const LEAKS: [string, RegExp][] = [
  ['a stack trace', /\n\s+at [^\n(]+\((?:\/|[A-Za-z]:\\|webpack|file:)[^\n]*:\d+:\d+\)/],
  // (Not "node_modules/": the dev server's own pages name modules by bundler ids like ./node_modules/next/…, which are no path on the server.)
  ['a file path on the server', /\/Users\/[A-Za-z]|\/home\/[a-z]+\/|\/var\/task\//],
  ['a Stripe secret', /\b(sk|rk)_(live|test)_[0-9A-Za-z]{10,}/],
  ['an AWS key', /\bAKIA[0-9A-Z]{16}\b/],
  ['a Clerk secret', /\bsk_(live|test)_[0-9A-Za-z]{20,}|whsec_[0-9A-Za-z]{10,}/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

async function send(request: APIRequestContext, r: Rng) {
  const route = r.pick(ROUTES);
  const method = r.pick(METHODS);
  const { tail, climbs } = route.catchAll ? junkTail(r) : { tail: '', climbs: false };
  const url = `${route.path}${tail ? `/${tail}` : ''}${junkQuery(r)}`;
  const body = method === 'GET' || method === 'HEAD' ? { headers: {} } : junkBody(r);
  // (Header values stay printable ASCII: nothing on the wire can carry more, and Node refuses the connection outright.)
  const ascii = (v: string) => v.replace(/[^\x20-\x7e]/g, '?');
  const headers = { ...body.headers, ...(r.chance(0.2) ? { authorization: `Bearer ${ascii(r.pick(NASTY_STRINGS).slice(0, 200))}` } : {}), ...(r.chance(0.15) ? { cookie: `__session=${r.pick(['x', 'eyJhbGciOiJub25lIn0.e30.', ''])}` } : {}) };
  const t0 = Date.now();
  const bodyKind = body.headers['content-type'] ?? 'none';
  try {
    const res = await request.fetch(url, { method, data: body.data, headers, failOnStatusCode: false, maxRedirects: 0, timeout: 20_000 });
    const text = method === 'HEAD' ? '' : await res.text().catch(() => '');
    return { route, method, url, climbs, status: res.status(), text, ms: Date.now() - t0, bodyKind, dropped: '', location: res.headers()['location'] ?? '' };
  } catch (e) {
    // (The connection itself failed: the server dropped it, or it timed out.)
    return { route, method, url, climbs, status: 0, text: '', ms: Date.now() - t0, bodyKind, dropped: String((e as Error).message).split('\n')[0], location: '' };
  }
}

for (let run = 0; run < RUNS; run++) {
  const seed = SEED + run;
  test(`a stranger sends junk to every API route: FUZZ_SEED=${seed}`, async ({ request }) => {
    test.setTimeout(Math.max(120_000, REQUESTS * 1_500));
    const r = rng(seed);
    const problems: string[] = [];
    for (let i = 0; i < REQUESTS; i++) {
      const s = await send(request, r);
      const what = `FUZZ_SEED=${seed} #${i}: ${s.method} ${s.url.slice(0, 160)} (${s.bodyKind}) → ${s.status}`;
      const has = s.route.methods.includes(s.method) || (s.method === 'HEAD' && s.route.methods.includes('GET'));
      for (const [name, pattern] of LEAKS) if (pattern.test(devOnly(s.text))) problems.push(`${what}: the response shows ${name}`);
      if (s.dropped) {
        // A route that refuses a stranger does so before reading the body (the middleware, or the
        // session check), and a server that answers before a large body has arrived may close the
        // connection under it: fine, so long as the server itself is still well.
        const well = (await request.get('/api/health', { failOnStatusCode: false }).catch(() => null))?.status() === 200;
        if (!well) problems.push(`${what}: the connection failed (${s.dropped}) and the server is not well after it`);
        // (Over Node's 16 KB limit on a request's head, the server may simply close the connection: it is protecting itself.)
        else if (s.route.open && has && s.url.length < 16_000) problems.push(`${what}: an open route dropped the connection: ${s.dropped}`);
        continue;
      }
      if (s.status >= 500) { problems.push(`${what}: the server failed: ${s.text.slice(0, 300)}`); continue; }
      if (!s.route.open) {
        // Behind sign-in: refused, whatever the method (refused before the method is looked at, rightly), or sent to sign in.
        // (OPTIONS is answered by Next itself, 204 and empty: it says which methods there are, and gives nothing away.)
        const preflight = s.method === 'OPTIONS' && s.status === 204 && s.text === '';
        if (s.status < 300 && !preflight) problems.push(`${what}: a route behind sign-in answered a stranger`);
        else if (s.status >= 400 && !REFUSALS.includes(s.status)) problems.push(`${what}: an unexpected refusal`);
      } else if (!has) {
        // Open, a method it does not have: 405 (OPTIONS: Next's own 204). Before any route is
        // matched, Next itself turns a URL away or tidies it: 400 for a malformed one (%c0%ae),
        // 404 where nothing matches (a catch-all with no path under it), 308 to its tidy form
        // (a backslash, a trailing slash), 414/431 for one too long.
        const ok = (s.method === 'OPTIONS' && s.status === 204) || [400, 404, 405, 414, 431].includes(s.status) || (s.status >= 300 && s.status < 400);
        if (!ok) problems.push(`${what}: expected 405 for a method the route does not have`);
      }
      // (Climbing out of the prebake folder: never served, and never sent on to another host, which is how this route hands out signed storage links.)
      const away = s.location !== '' && !/^\/|^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(s.location);
      // (An OPTIONS preflight is Next's own empty 204 for any path: it serves nothing.)
      const served = s.status < 300 && !(s.method === 'OPTIONS' && s.status === 204 && s.text === '');
      if (s.climbs && (served || away)) problems.push(`${what}: served a path that climbs out of its folder${away ? `, sent on to ${s.location.slice(0, 80)}` : ''}`);
      if (s.ms > 15_000) problems.push(`${what}: took ${s.ms} ms`);
      if (problems.length >= 8) break;
    }
    // And it is still well afterwards.
    expect((await request.get('/api/health')).status(), `FUZZ_SEED=${seed}: healthy afterwards`).toBe(200);
    expect(problems, `FUZZ_SEED=${seed}: ${problems.length} problem(s); replay with FUZZ_SEED=${seed}`).toEqual([]);
  });
}
