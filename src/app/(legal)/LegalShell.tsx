import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/shared/Wordmark';

// The page every legal document is set on (and Delete my data): the landing page's paper and
// type (legal.css beside this file; not main.landing itself, which is the landing's own scroll and
// motion rules too), one column of text, the date under the title, and
// at the foot the same five links the landing page's footer has, so a reader can go from one
// to the next. Nothing else: no cards, no sidebar.

/** The landing footer's legal links, in its order. */
export const LEGAL_LINKS = [
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
  { href: '/biometric-notice', label: 'Biometric notice' },
  { href: '/delete-my-data', label: 'Delete my data' },
  { href: '/contact', label: 'Contact' },
];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** '2026-12-01' written out: 'December 1, 2026'. */
export function longDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${MONTHS[parseInt(m, 10) - 1]} ${parseInt(d, 10)}, ${y}`;
}

export function LegalShell({
  title,
  updated,
  path,
  children,
}: {
  title: string;
  /** The day the page last changed, as YYYY-MM-DD. */
  updated: string;
  /** This page's own path ('/privacy'), marked in the links at the foot. */
  path?: string;
  children: ReactNode;
}) {
  return (
    <main className="legal-page">
      <div className="legal-shell">
        <nav className="legal-nav" aria-label="ShapeUp">
          <Link href="/" className="legal-nav__home" aria-label="ShapeUp home">
            <Wordmark size={24} />
          </Link>
          <Link href="/contact" className="legal-nav__link">Contact</Link>
        </nav>

        <article>
          <header className="legal-head">
            <h1 className="legal-title">{title}</h1>
            <p className="legal-date">Last updated <time dateTime={updated}>{longDate(updated)}</time></p>
          </header>
          <div className="legal-prose">{children}</div>
        </article>

        <footer className="legal-foot">
          <nav className="legal-foot__links" aria-label="Legal">
            {LEGAL_LINKS.map((link) => (
              <Link key={link.href} href={link.href} aria-current={link.href === path ? 'page' : undefined}>{link.label}</Link>
            ))}
          </nav>
          <p className="legal-foot__ask">
            Questions? <a href="mailto:shapeup.ai@gmail.com">shapeup.ai@gmail.com</a>
          </p>
        </footer>
      </div>
    </main>
  );
}
