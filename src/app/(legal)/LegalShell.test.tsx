// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { LEGAL_LINKS, LegalShell, longDate } from './LegalShell';
import { legalPages, legalSlugs } from './legalPages';
import { LIGHT_ONLY_ROUTES, resolveDark } from '@/lib/theme';

afterEach(cleanup);

const css = readFileSync(join(process.cwd(), 'src/app/(legal)/legal.css'), 'utf8');

describe('LegalShell', () => {
  it('writes the date out under the title, and keeps the machine date on it', () => {
    expect(longDate('2026-12-01')).toBe('December 1, 2026');
    expect(longDate('2026-06-08')).toBe('June 8, 2026');
    render(<LegalShell title="Privacy Policy" updated="2026-12-01" path="/privacy"><p>Body</p></LegalShell>);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Privacy Policy');
    const time = screen.getByText('December 1, 2026');
    expect(time.tagName).toBe('TIME');
    expect(time.getAttribute('datetime')).toBe('2026-12-01');
    expect(time.parentElement!.textContent).toBe('Last updated December 1, 2026');
  });

  it('is one page of text: the brand goes home, the body is there, and the old shell\'s labels are gone', () => {
    const { container } = render(<LegalShell title="Terms of Service" updated="2026-06-08" path="/terms"><h2>Use</h2><p>Words</p></LegalShell>);
    expect(container.querySelector('main')!.className).toBe('legal-page');
    expect(screen.getByRole('link', { name: 'ShapeUp home' }).getAttribute('href')).toBe('/');
    expect(container.querySelector('.legal-prose')!.textContent).toBe('UseWords');
    expect(container.textContent).not.toMatch(/Trust center|Back to ShapeUp/);
    expect(container.querySelectorAll('h1')).toHaveLength(1);
  });

  it('ends with the landing footer\'s five links, this page marked, and where to write', () => {
    render(<LegalShell title="Biometric Data Notice And Consent" updated="2026-12-01" path="/biometric-notice"><p>Body</p></LegalShell>);
    const foot = within(screen.getByRole('navigation', { name: 'Legal' }));
    expect(LEGAL_LINKS.map((l) => l.label)).toEqual(['Privacy', 'Terms', 'Biometric notice', 'Delete my data', 'Contact']);
    for (const link of LEGAL_LINKS) expect(foot.getByRole('link', { name: link.label }).getAttribute('href')).toBe(link.href);
    expect(foot.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent)).toEqual(['Biometric notice']);
    expect(screen.getByRole('link', { name: 'shapeup.ai@gmail.com' }).getAttribute('href')).toBe('mailto:shapeup.ai@gmail.com');
  });

  it('every link at the foot goes to a page that exists', () => {
    for (const { href } of LEGAL_LINKS) {
      const name = href.slice(1);
      expect(legalSlugs.includes(name) || name === 'delete-my-data' || name === 'contact', href).toBe(true);
    }
  });
});

describe('the legal pages\' look', () => {
  it('they are light whatever the visitor\'s theme: the page names its own inks, the light ones, so the app\'s dark palette does not reach it', () => {
    const page = /\.legal-page \{([^}]*)\}/.exec(css)![1];
    for (const ink of ['--ink: #2a201a', '--char: #4a3a2e', '--cream: #fff8ea', '--biscuit: #f6ecd8', '--tomato: #d94e3a']) expect(page).toContain(ink);
    expect(page).toContain('color-scheme: light');
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/\.dark/); // no dark rules of its own
  });

  it('and every one of them is a light-only route, so the page behind the paper is light as well', () => {
    for (const path of [...legalSlugs.map((slug) => `/${slug}`), '/delete-my-data']) {
      expect(LIGHT_ONLY_ROUTES.has(path), path).toBe(true);
      expect(resolveDark('dark', path, true), path).toBe(false);
    }
  });

  it('the title is the landing\'s heavy Geist and the text Montserrat in a column narrow enough to read; no serif, no italics, no capitals', () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(rules).toMatch(/\.legal-title \{[^}]*font-family: var\(--font-geist\)[^}]*font-weight: 800/);
    expect(rules).toMatch(/\.legal-page \.legal-prose \{ font-family: var\(--font-montserrat\)[^}]*font-size: 16px/);
    expect(rules).toMatch(/\.legal-shell \{ max-width: 728px/);
    expect(rules).not.toMatch(/fraunces|italic|uppercase/i);
    // The layout brings the stylesheet in for every page under it.
    expect(readFileSync(join(process.cwd(), 'src/app/(legal)/layout.tsx'), 'utf8')).toContain("import './legal.css';");
  });

  it('no page\'s text was changed by the new look: each still has its title and a date', () => {
    for (const slug of legalSlugs) {
      expect(legalPages[slug].title.length, slug).toBeGreaterThan(3);
      expect(legalPages[slug].updated, slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
