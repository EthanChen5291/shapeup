import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// What the browser's tab says. The landing page: the name, and nothing after it. Every other
// page that names itself: a word or a few, then the name ("Pricing | ShapeUp").

const APP = join(process.cwd(), 'src/app');
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => { const path = join(dir, name); return statSync(path).isDirectory() ? files(path) : /\.(tsx|ts)$/.test(name) && !/\.test\./.test(name) ? [path] : []; });

describe('tab titles', () => {
  it('the landing page\'s tab is just ShapeUp', () => {
    const layout = readFileSync(join(APP, 'layout.tsx'), 'utf8');
    expect(layout.match(/export const metadata: Metadata = \{[\s\S]*?\n  title: '([^']*)',/)![1]).toBe('ShapeUp');
  });

  it('no page\'s tab carries a slogan: a short name of the page, then ShapeUp', () => {
    const titles = files(APP).flatMap((path) => [...readFileSync(path, 'utf8').matchAll(/^  title: '([^']*\| ShapeUp)',/gm)].map((m) => m[1]));
    expect(titles.length).toBeGreaterThan(5);
    for (const title of titles) {
      const [page, name, ...more] = title.split(' | ');
      expect(more, title).toHaveLength(0);
      expect(name).toBe('ShapeUp');
      expect(page.split(' ').length, title).toBeLessThanOrEqual(3);
    }
  });
});
