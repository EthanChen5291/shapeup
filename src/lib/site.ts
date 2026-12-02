// Where the site lives and which of its pages are for search engines. Read by app/robots.ts,
// app/sitemap.ts and the root layout's metadata.

/** The host visitors end on: the bare domain redirects here. */
export const SITE_URL = 'https://www.tryshapeup.cc';

/** Pages worth finding from a search, most important first. */
export const INDEXED_PATHS = [
  '/',
  '/for-barbers',
  '/pricing',
  '/contact',
  '/privacy',
  '/terms',
  '/biometric-notice',
  '/cookies',
  '/accessibility',
  '/acceptable-use',
  '/delete-my-data',
] as const;

/** Signed-in, internal and machine-only paths: crawlers are told not to fetch these (robots.txt).
    (/sign-in and /sign-up stay fetchable and say no-index themselves, in their layouts.) */
export const UNINDEXED_PREFIXES = [
  '/dashboard',
  '/studio/',
  '/barber',
  '/admin',
  '/admin-admin',
  '/lab/',
  '/api/',
  '/sso-callback',
  '/ingest/',
] as const;

/** For a page's own metadata: keep it out of search results (links on it may still be followed). */
export const NO_INDEX = { index: false, follow: false } as const;
