// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { Wordmark } from './Wordmark';

afterEach(() => cleanup());

describe('Wordmark', () => {
  it('writes the name one way: "shapeup", lower case, the "up" in tomato, in the landing page\'s letter', () => {
    const { container } = render(<Wordmark />);
    const word = container.firstElementChild as HTMLElement;
    expect(word.textContent).toBe('shapeup');
    expect(word).toHaveClass('wordmark');
    expect(word).not.toHaveClass('type-chonk'); // (its letter is its own: not the page's display face)
    expect(word.querySelector('em')!.textContent).toBe('up');
    expect(word.querySelector('em')!.style.color).toBe('var(--tomato)');
    expect(word.style.color).toBe('var(--ink)');
  });

  it('takes a size, and a fixed cream for surfaces that are dark in both themes', () => {
    const { container } = render(<Wordmark size={24} onDark />);
    const word = container.firstElementChild as HTMLElement;
    expect(word.style.fontSize).toBe('24px');
    expect(word.style.color).toBe('rgb(255, 248, 234)');
  });
});

describe('the name is written by hand nowhere else', () => {
  // Any other "shape<em>up</em>" in a component is a second wordmark waiting to drift.
  const SRC = join(process.cwd(), 'src');
  const files: string[] = [];
  const walk = (dir: string) => { for (const name of readdirSync(dir)) { const p = join(dir, name); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx$/.test(name) && !/\.test\.tsx$/.test(name)) files.push(p); } };
  walk(SRC);

  it('no component but Wordmark spells out shape<em>up</em>', () => {
    const offenders = files.filter((f) => !f.endsWith('components/shared/Wordmark.tsx') && /shape<em[^>]*>up<\/em>/.test(readFileSync(f, 'utf8'))).map((f) => f.slice(SRC.length + 1));
    expect(offenders).toEqual([]);
  });
});
