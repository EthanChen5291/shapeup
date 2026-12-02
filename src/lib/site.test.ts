import { describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import nextConfig from '../../next.config';
import { legalSlugs } from '@/app/(legal)/legalPages';
import { INDEXED_PATHS, NO_INDEX, SITE_URL, UNINDEXED_PREFIXES } from './site';

// (The route layouts import the preloaded serif; the font loader only runs inside Next's build.)
vi.mock('next/font/google', () => ({ Fraunces: () => ({ className: 'fraunces', variable: 'fraunces-var', style: {} }) }));

const APP = join(process.cwd(), 'src/app');

describe('robots.txt', () => {
  const rules = robots();
  const rule = Array.isArray(rules.rules) ? rules.rules[0] : rules.rules;

  it('lets crawlers in, keeps them out of the signed-in, internal and machine-only paths, and names the sitemap', () => {
    expect(rule.userAgent).toBe('*');
    expect(rule.allow).toBe('/');
    for (const prefix of ['/dashboard', '/studio/', '/admin', '/api/', '/lab/', '/barber']) expect(rule.disallow, prefix).toContain(prefix);
    expect(rules.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
  });

  it('never blocks a page the sitemap offers', () => {
    for (const path of INDEXED_PATHS) {
      for (const prefix of UNINDEXED_PREFIXES) expect(path.startsWith(prefix), `${path} vs ${prefix}`).toBe(false);
    }
    // (/barber must not swallow /for-barbers or a barber's own page /b/…)
    expect('/for-barbers'.startsWith('/barber')).toBe(false);
  });
});

describe('sitemap.xml', () => {
  const entries = sitemap();

  it('lists exactly the public pages, on the www host, the landing page first', () => {
    expect(SITE_URL).toBe('https://www.tryshapeup.cc');
    expect(entries.map((e) => e.url)).toEqual(INDEXED_PATHS.map((p) => `${SITE_URL}${p === '/' ? '' : p}`));
    expect(entries[0].url).toBe(SITE_URL);
    expect(entries[0].priority).toBe(1);
  });

  it('every page it lists exists: a route folder, or one of the legal pages', () => {
    for (const path of INDEXED_PATHS) {
      const name = path.slice(1);
      const isRoute = path === '/' ? existsSync(join(APP, 'page.tsx')) : existsSync(join(APP, name, 'page.tsx')) || existsSync(join(APP, '(legal)', name, 'page.tsx'));
      expect(isRoute || legalSlugs.includes(name), path).toBe(true);
    }
  });
});

describe('pages kept out of search results', () => {
  it.each(['dashboard', 'studio', 'barber', 'admin', 'admin-admin', 'lab', 'sso-callback', 'sign-in', 'sign-up'])('%s says no-index in its own layout, and has a title of its own', async (route) => {
    const { metadata } = await import(`@/app/${route}/layout`);
    expect(metadata.robots).toEqual(NO_INDEX);
    expect(metadata.title).toMatch(/^.+ \| ShapeUp$/);
  });

  it('pricing is indexed, with its own title and description', async () => {
    const { metadata } = await import('@/app/pricing/layout');
    expect(metadata.robots).toBeUndefined();
    expect(metadata.title).toBe('Pricing | ShapeUp');
    expect(metadata.description.length).toBeGreaterThan(40);
  });
});

describe('the share picture', () => {
  it('is declared at its real size in the root layout', async () => {
    const { width, height } = await sharp(join(process.cwd(), 'public/og.jpg')).metadata();
    expect([width, height]).toEqual([1200, 630]); // the size a wide link card wants
    const layout = readFileSync(join(APP, 'layout.tsx'), 'utf8');
    expect(layout).toContain(`images: [{ url: '/og.jpg', width: ${width}, height: ${height},`);
    expect(layout).toContain("card: 'summary_large_image'");
    expect(layout).toContain('metadataBase: new URL(SITE_URL)');
  });
});

describe('response headers', () => {
  it('allow the camera on our own pages only, and no microphone or location at all', async () => {
    const groups = await nextConfig.headers!();
    const all = groups.find((g) => g.source === '/(.*)')!.headers;
    const policy = all.find((h) => h.key === 'Permissions-Policy')!.value;
    expect(policy).toContain('camera=(self)');
    expect(policy).toContain('microphone=()');
    expect(policy).toContain('geolocation=()');
  });
});

describe('the heavy display serif is fetched early only where a page opens on it', () => {
  const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

  it('the root layout declares it for every page but does not preload it', () => {
    const layout = read('src/app/layout.tsx');
    const call = layout.slice(layout.indexOf('const fraunces = Fraunces({'), layout.indexOf('});', layout.indexOf('const fraunces = Fraunces({')));
    expect(call).toContain("variable: '--font-fraunces'");
    expect(call).toContain('preload: false');
  });

  it('the preloaded copy asks for the same files: same subsets, styles and axes', () => {
    const preload = read('src/lib/preloadFraunces.ts');
    for (const option of ["subsets: ['latin']", "style: ['normal', 'italic']", "axes: ['SOFT', 'WONK', 'opsz']", "display: 'swap'"]) {
      expect(read('src/app/layout.tsx'), option).toContain(option);
      expect(preload, option).toContain(option);
    }
    expect(preload).toContain('preload: true');
  });

  it.each(['dashboard/layout.tsx', 'studio/layout.tsx', 'barber/layout.tsx', 'pricing/layout.tsx', '(legal)/layout.tsx', 'for-barbers/page.tsx'])('%s imports it', (file) => {
    expect(read(`src/app/${file}`)).toContain("import '@/lib/preloadFraunces';");
  });

  it('the landing page does not', () => {
    expect(read('src/app/page.tsx')).not.toContain('preloadFraunces');
    expect(read('src/components/LandingPage.tsx')).not.toContain('preloadFraunces');
  });
});
