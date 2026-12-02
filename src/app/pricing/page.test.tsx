// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('@clerk/nextjs', () => ({ useUser: () => ({ isSignedIn: false }), useClerk: () => ({ openSignIn: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('@/lib/i18n', () => ({ useT: () => (s: string) => s }));
vi.mock('@/lib/checkout', () => ({ startCheckout: vi.fn() }));

import PricingPage from './page';

afterEach(() => cleanup());

describe('pricing page, on its charcoal card', () => {
  // The card is a dark picture in both themes. Theme variables flip in dark mode
  // (--cream becomes the dark panel grey), so text on the card must not use them.
  it('the heading is a fixed light colour, not a theme variable', () => {
    render(<PricingPage />);
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.style.color).toBe('rgb(255, 248, 234)');
    expect(heading.getAttribute('style')).not.toContain('var(--cream)');
  });

  it('the call to action keeps dark text on butter in both themes', () => {
    render(<PricingPage />);
    const cta = screen.getByRole('button', { name: 'Start free' });
    expect(cta.style.color).toBe('rgb(42, 32, 26)');
    expect(cta.style.background).toBe('rgb(255, 231, 176)');
  });

  it('nothing on the page takes its text colour from --cream', () => {
    const { container } = render(<PricingPage />);
    const offenders = [...container.querySelectorAll<HTMLElement>('[style]')].filter((el) => /(^|;)\s*color:\s*var\(--cream\)/.test(el.getAttribute('style') ?? ''));
    expect(offenders).toHaveLength(0);
  });

  it('the nav writes the brand once, as the shared wordmark', () => {
    const { container } = render(<PricingPage />);
    const marks = container.querySelectorAll('.wordmark');
    expect(marks).toHaveLength(1);
    expect(marks[0].textContent).toBe('shapeup');
  });
});
