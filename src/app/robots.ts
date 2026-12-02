import type { MetadataRoute } from 'next';
import { SITE_URL, UNINDEXED_PREFIXES } from '@/lib/site';

// /robots.txt. Without it the request fell through to the legal pages' [slug] route and 404ed.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: [...UNINDEXED_PREFIXES] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
