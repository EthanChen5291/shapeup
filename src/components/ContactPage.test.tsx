// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';

vi.mock('convex/react', () => ({ useMutation: () => vi.fn() }));
vi.mock('@convex/_generated/api', () => ({ api: { contact: { submitMessage: 'contact:submitMessage' } } }));
vi.mock('@clerk/nextjs', () => ({
  useUser: () => ({ isSignedIn: false }),
  useClerk: () => ({ openSignIn: vi.fn() }),
}));
vi.mock('@/components/AppUI', () => ({
  BarberMascot: () => <span />,
  BouncyButton: ({ children, ...p }: React.ComponentProps<'button'>) => <button {...p}>{children}</button>,
}));
vi.mock('@/components/PricingPopup', () => ({ PricingPopup: () => null }));

import ContactPage from './ContactPage';

afterEach(cleanup);

describe('ContactPage', () => {
  it('uses the landing shell and title', () => {
    const { container } = render(<ContactPage />);
    expect(container.querySelector('main')?.classList.contains('landing')).toBe(true);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Contact Us');
    // One colour all through: "Us" is not picked out.
    expect(screen.getByRole('heading', { level: 1 }).querySelector('em, span')).toBeNull();
    // Where to write, and how soon to expect an answer.
    const mail = container.querySelector('a[href^="mailto:"]')!;
    expect(mail.getAttribute('href')).toBe('mailto:shapeup.ai@gmail.com');
    expect(mail.textContent).toContain('shapeup.ai@gmail.com');
    expect(container.textContent).toContain('Typically replies within 3 business days.');
    expect(container.textContent).not.toContain('within a business day');
    expect(container.textContent).not.toContain('ethan@tryshapeup.cc');
  });

  it('marks "contact us" as the current page', () => {
    render(<ContactPage />);
    expect(screen.getByRole('link', { name: 'contact us' }).getAttribute('aria-current')).toBe('page');
  });

  it('has six topics, the first selected; picking another changes the hint', () => {
    render(<ContactPage />);
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(6);
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    expect(screen.getAllByText('Something broke or my scan looks off').length).toBeGreaterThan(0);
    fireEvent.click(radios[2]);
    expect(radios[2].getAttribute('aria-checked')).toBe('true');
    expect(radios[0].getAttribute('aria-checked')).toBe('false');
    expect(screen.getAllByText('Delete my photo or data, or a privacy question').length).toBeGreaterThan(0);
  });

  it('has the standard placeholders and a labelled submit button', () => {
    render(<ContactPage />);
    expect(screen.getByPlaceholderText('Jane Doe')).toBeTruthy();
    expect(screen.getByPlaceholderText('name@example.com')).toBeTruthy();
    expect(screen.getByPlaceholderText('How can we help? Please include any details that will help us respond.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /send message/i })).toBeTruthy();
  });
});
