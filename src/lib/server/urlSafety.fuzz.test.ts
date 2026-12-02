// Fuzzing the SSRF guard: the server fetches URLs a client names (/api/splat, the hair-edit
// routes), so whatever spelling of a private or internal address the fuzzer comes up with
// (decimal, hex, octal and short IPv4 forms, IDN digits, percent-encoding, userinfo tricks,
// IPv6 loopback, case and port games) is refused, every non-http(s) scheme is refused, and
// ordinary public hosts still pass. Seeded: a failure names its seed; replay it with
// FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).
//
// The guard is syntactic: a public name that resolves to a private address (DNS rebinding,
// *.nip.io) and a public URL that redirects inward are out of its reach and not tested here.

import { describe, expect, it } from 'vitest';

import { isSafeImageSource, isSafeRemoteUrl, parseSafeRemoteUrl } from './urlSafety';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

type Quad = [number, number, number, number];
const PRIVATE_V4: Array<(r: Rng) => Quad> = [
  (r) => [127, r.int(0, 255), r.int(0, 255), r.int(0, 255)],
  (r) => [10, r.int(0, 255), r.int(0, 255), r.int(0, 255)],
  (r) => [172, r.int(16, 31), r.int(0, 255), r.int(0, 255)],
  (r) => [192, 168, r.int(0, 255), r.int(0, 255)],
  (r) => [169, 254, r.int(0, 255), r.int(0, 255)], // link-local, incl. cloud metadata 169.254.169.254
  (r) => [0, r.int(0, 255), r.int(0, 255), r.int(0, 255)],
];

/** One IPv4 address in one of the many spellings the WHATWG URL parser folds back to it. */
function spellV4(r: Rng, [a, b, c, d]: Quad): string {
  const n = ((a << 24) >>> 0) + (b << 16) + (c << 8) + d;
  const part = (v: number) => r.pick([String(v), `0x${v.toString(16)}`, `0X${v.toString(16).toUpperCase()}`, `0${v.toString(8)}`]);
  switch (r.int(0, 6)) {
    case 0: return `${a}.${b}.${c}.${d}`;
    case 1: return String(n); // one decimal number
    case 2: return `0x${n.toString(16)}`;
    case 3: return `0${n.toString(8)}`;
    case 4: return `${part(a)}.${part(b)}.${part(c)}.${part(d)}`;
    case 5: return `${part(a)}.${part((b << 16) + (c << 8) + d)}`; // a.bcd short form
    default: return `${a}.${b}.${c}.${d}`.replace(/\d/g, (ch) => (r.chance(0.3) ? `%3${ch}` : ch)); // percent-encoded digits
  }
}

/** Wraps a host in a URL with the decoration a fuzzer would try. */
function url(r: Rng, host: string): string {
  const scheme = r.pick(['http', 'https', 'HTTP', 'HtTpS']);
  const userinfo = r.pick(['', '', 'user@', 'user:pass@', 'evil.com@', '@']);
  const port = r.pick(['', '', ':80', ':443', ':8080', ':0', ':65535']);
  const path = r.pick(['', '/', '/latest/meta-data/', '/x?y=https://example.com', '#frag', '/..%2f']);
  const slashes = r.pick(['//', '//', '/\\', '\\\\', '///']);
  return `${scheme}:${slashes}${userinfo}${host}${port}${path}`;
}

const LOCALHOST_NAMES = (r: Rng) => r.pick(['localhost', 'LOCALHOST', 'LocalHost', 'a.localhost', 'x.y.localhost', 'LOCALHOST'.toLowerCase(), '[::1]', '[0:0:0:0:0:0:0:1]', '[::0001]']);

describe('parseSafeRemoteUrl refuses private and internal hosts (fuzz)', () => {
  it('in any spelling the URL parser normalises (IPv4 forms, localhost names, IPv6 loopback, userinfo, ports, schemes)', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(1500); run++) {
      const r = rng(seed + run);
      const host = r.chance(0.75) ? spellV4(r, r.pick(PRIVATE_V4)(r)) : LOCALHOST_NAMES(r);
      const value = url(r, host);
      let parsed: URL | null = null;
      try { parsed = new URL(value); } catch { /* not a URL at all: also refused */ }
      expect(parseSafeRemoteUrl(value), `FUZZ_SEED=${seed + run}: ${value} → ${parsed?.hostname}`).toBeNull();
      expect(isSafeRemoteUrl(value), `FUZZ_SEED=${seed + run}`).toBe(false);
    }
  });

  it('refuses every scheme but http and https, whatever the host', () => {
    const seed = fuzzSeed();
    const schemes = ['file', 'ftp', 'gopher', 'data', 'javascript', 'blob', 'ws', 'wss', 'dict', 'ldap', 'jar', 'view-source', 'chrome', 'about', 'httpx', 'https+unix', 'h\ttp'];
    for (let run = 0; run < fuzzRuns(500); run++) {
      const r = rng(seed + run);
      const value = `${r.pick(schemes)}:${r.pick(['//', '', '///'])}${r.pick(['example.com', '127.0.0.1', 'etc/passwd', 'x'])}${r.pick(['', '/a', ':80/'])}`;
      expect(parseSafeRemoteUrl(value), `FUZZ_SEED=${seed + run}: ${value}`).toBeNull();
    }
  });

  it('lets ordinary public hosts through, as the URL the parser made of them', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(500); run++) {
      const r = rng(seed + run);
      const label = r.pick(['example', 'cdn', 'bucket', 's3', 'images', 'a1', 'xn--bcher-kva']);
      const host = r.chance(0.7)
        ? `${label}.${r.pick(['com', 'net', 'org', 'amazonaws.com', 'cloudfront.net'])}`
        : `${r.pick([8, 1, 34, 52, 104, 151, 203])}.${r.int(0, 255)}.${r.int(0, 255)}.${r.int(1, 254)}`;
      const value = `https://${host}${r.pick(['', '/', '/a.splat', ':8443/x'])}`;
      const parsed = parseSafeRemoteUrl(value);
      expect(parsed?.hostname, `FUZZ_SEED=${seed + run}: ${value}`).toBe(new URL(value).hostname);
    }
  });

  it('never throws on random strings', () => {
    const seed = fuzzSeed();
    const chars = [...'htps:/\\@.[]%0123456789abcdefx:#?', '\u0000', '\t', '\n', ' ', 'é', '。', '①', '\ud800'];
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const value = Array.from({ length: r.int(0, 40) }, () => r.pick(chars)).join('');
      expect(() => { parseSafeRemoteUrl(value); isSafeImageSource(value); }, `FUZZ_SEED=${seed + run}: ${JSON.stringify(value)}`).not.toThrow();
    }
  });
});

describe('isSafeImageSource (fuzz)', () => {
  it('only data:image URLs, our own /api/img path, or a safe remote URL; never another relative or protocol-relative path', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(500); run++) {
      const r = rng(seed + run);
      const value = r.pick(['/api/img', '/api/img?key=a', '/api/imgx', '/api/img/../admin', '//127.0.0.1/api/img', '/\\evil.com', '/api/IMG', 'api/img', '/', '//evil.com',
        'data:image/png;base64,AAAA', 'data:text/html,x', ' data:image/png', 'https://example.com/a.png', 'http://10.0.0.1/a.png']);
      const want = value.startsWith('data:image') || /^\/api\/img(\?|$)/.test(value) || isSafeRemoteUrl(value);
      expect(isSafeImageSource(value), `FUZZ_SEED=${seed + run}: ${value}`).toBe(want);
      if (value.startsWith('/') && !/^\/api\/img(\?|$)/.test(value)) expect(isSafeImageSource(value), value).toBe(false);
    }
  });
});

// Gaps the fuzzing found, fixed in urlSafety.ts (2026-12-02): the IPv6 checks looked at the
// hostname as a string, which the URL parser keeps in brackets and compresses (and rewrites an
// embedded IPv4 as hex: [::ffff:7f00:1]), so private IPv6 and IPv4-mapped addresses got through;
// `localhost.` was not `localhost`; carrier-grade NAT was not counted as private. And public names
// beginning `fc`/`fd` (fcbarcelona.com) were refused by mistake.
describe('urlSafety: the gaps fuzzing found', () => {
  const allowed = (value: string) => parseSafeRemoteUrl(value) !== null;
  it('IPv4-mapped loopback http://[::ffff:127.0.0.1]/ is refused', () => expect(allowed('http://[::ffff:127.0.0.1]/')).toBe(false));
  it('the IPv4-mapped metadata address http://[::ffff:169.254.169.254]/ is refused', () => expect(allowed('http://[::ffff:169.254.169.254]/latest/meta-data/')).toBe(false));
  it('IPv6 unique-local http://[fd00::1]/ is refused', () => expect(allowed('http://[fd00::1]/')).toBe(false));
  it('IPv6 link-local http://[fe80::1]/ is refused', () => expect(allowed('http://[fe80::1]/')).toBe(false));
  it('the IPv6 unspecified address http://[::]/ is refused', () => expect(allowed('http://[::]/')).toBe(false));
  it('http://localhost./ (trailing dot) is refused', () => expect(allowed('http://localhost./')).toBe(false));
  it('carrier-grade NAT 100.64.0.0/10 (shared address space, internal on some clouds) is refused', () => expect(allowed('http://100.64.0.1/')).toBe(false));
  it('the same through the other ways of writing them: compressed, expanded, NAT64, the old IPv4-compatible form, multicast', () => {
    for (const value of ['http://[0:0:0:0:0:ffff:a9fe:a9fe]/', 'http://[::ffff:a9fe:a9fe]/', 'http://[64:ff9b::a9fe:a9fe]/', 'http://[::127.0.0.1]/', 'http://[::1]/', 'http://[fc00::]/', 'http://[FDAB::1]/', 'http://[fe80::1%25eth0]/', 'http://[ff02::1]/', 'http://224.0.0.1/', 'http://LOCALHOST../'])
      expect(allowed(value), value).toBe(false);
  });
  it('public addresses and names still pass, including names that begin like a private IPv6 prefix', () => {
    for (const value of ['https://fcbarcelona.com/x', 'https://fd.example.org/', 'https://fe80.example.com/', 'http://[2001:4860:4860::8888]/', 'http://[::ffff:808:808]/', 'http://8.8.8.8/', 'http://100.63.255.255/', 'http://100.128.0.1/'])
      expect(allowed(value), value).toBe(true);
  });
});
