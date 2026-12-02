import type { MetadataRoute } from 'next';
import { INDEXED_PATHS, SITE_URL } from '@/lib/site';

// /sitemap.xml: the public pages only (lib/site's INDEXED_PATHS).
export default function sitemap(): MetadataRoute.Sitemap {
  return INDEXED_PATHS.map((path) => ({
    url: `${SITE_URL}${path === '/' ? '' : path}`,
    changeFrequency: path === '/' ? 'weekly' : 'monthly',
    priority: path === '/' ? 1 : path === '/for-barbers' || path === '/pricing' ? 0.7 : 0.3,
  }));
}
