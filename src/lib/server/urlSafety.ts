function isPrivateIPv4(hostname: string): boolean {
  const parts = hostname.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }

  const [a, b] = parts;
  return (
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT (100.64.0.0/10): internal on some clouds
    a === 0 ||
    a >= 224 // multicast and reserved
  );
}

/** An IPv6 literal as the URL parser writes it (in brackets, lowercase, compressed with "::",
    an embedded IPv4 already turned into two hex groups: [::ffff:127.0.0.1] is [::ffff:7f00:1]),
    as its eight 16-bit groups; null if it is not one. */
function ipv6Groups(hostname: string): number[] | null {
  if (!hostname.startsWith('[') || !hostname.endsWith(']')) return null;
  const inner = hostname.slice(1, -1);
  const halves = inner.split('::');
  if (halves.length > 2) return null;
  const groups = (part: string) => (part ? part.split(':').map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN)) : []);
  const head = groups(halves[0]);
  const tail = halves.length === 2 ? groups(halves[1]) : [];
  const all = halves.length === 2 ? [...head, ...new Array<number>(8 - head.length - tail.length).fill(0), ...tail] : head;
  return all.length === 8 && all.every((g) => Number.isInteger(g)) ? all : null;
}

/** Loopback, unspecified, unique-local (fc00::/7), link-local (fe80::/10), site-local, multicast,
    and any IPv4 carried inside an IPv6 address (mapped ::ffff:a.b.c.d, the old compatible
    ::a.b.c.d, NAT64 64:ff9b::a.b.c.d) whose IPv4 is private: [::ffff:169.254.169.254] is the
    cloud metadata address. */
function isPrivateIPv6(hostname: string): boolean {
  const g = ipv6Groups(hostname);
  if (!g) return false;
  const zero = (from: number, to: number) => g.slice(from, to).every((x) => x === 0);
  if (zero(0, 7) && g[7] <= 1) return true; // :: and ::1
  const embedded = `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
  if (zero(0, 5) && (g[5] === 0xffff || g[5] === 0) && isPrivateIPv4(embedded)) return true;
  if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6) && isPrivateIPv4(embedded)) return true;
  return (g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0 || (g[0] & 0xff00) === 0xff00;
}

function isPrivateHostname(hostname: string): boolean {
  // (A trailing dot names the same host: localhost. is localhost.)
  const normalized = hostname.toLowerCase().replace(/\.+$/, '');
  return (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    isPrivateIPv6(normalized) ||
    isPrivateIPv4(normalized)
  );
}

export function parseSafeRemoteUrl(value: string): URL | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (isPrivateHostname(url.hostname)) return null;
  return url;
}

export function isSafeRemoteUrl(value: string): boolean {
  return parseSafeRemoteUrl(value) !== null;
}

export function isSafeImageSource(value: string): boolean {
  if (value.startsWith('data:image')) return true;
  // Allow our own internal S3 proxy path (relative URL, safe to self-fetch)
  if (/^\/api\/img(\?|$)/.test(value)) return true;
  return isSafeRemoteUrl(value);
}
