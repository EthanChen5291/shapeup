// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';

vi.mock('convex/react', () => ({ useMutation: () => vi.fn() }));
vi.mock('@convex/_generated/api', () => ({ api: { contact: { submitMessage: 'contact:submitMessage' } } }));
vi.mock('@clerk/nextjs', () => ({
  useUser: () => ({ isSignedIn: false }),
  useClerk: () => ({ openSignIn: vi.fn() }),
}));
vi.mock('@/components/shared/AppUI', () => ({
  BarberMascot: () => <span />,
  BouncyButton: ({ children, ...p }: React.ComponentProps<'button'>) => <button {...p}>{children}</button>,
}));
vi.mock('@/components/shared/PricingPopup', () => ({ PricingPopup: () => null }));

// Swappable translator so tests can run the page in English, in Spanish, or
// record every key it asks for.
const tMock = vi.hoisted(() => ({ impl: (s: string, v?: Record<string, string | number>) => s as string | undefined }));
vi.mock('@/lib/i18n', () => ({
  useT: () => (s: string, v?: Record<string, string | number>) => tMock.impl(s, v) as string,
}));

import ContactPage from './ContactPage';
import { es } from '@/lib/i18n/es';

const interpolate = (s: string, v?: Record<string, string | number>) =>
  v ? Object.entries(v).reduce((o, [k, x]) => o.replaceAll(`{${k}}`, String(x)), s) : s;

beforeEach(() => {
  tMock.impl = (s) => s;
});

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

  it('shows Spanish for the heading, field labels and submit button', () => {
    tMock.impl = (s, v) => interpolate(es[s] ?? s, v);
    render(<ContactPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Contáctanos');
    expect(screen.getByText('Tu nombre')).toBeTruthy();
    expect(screen.getByText('Correo electrónico')).toBeTruthy();
    expect(screen.getByText('Mensaje')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enviar mensaje →' })).toBeTruthy();
    // Topic labels are translated for display; the submitted value is unchanged.
    expect(screen.getByRole('radio', { name: 'Ayuda y soporte' })).toBeTruthy();
  });

  it('has a Spanish entry for every string the page translates', () => {
    const keys = new Set<string>();
    tMock.impl = (s) => { keys.add(s); return s; };
    render(<ContactPage />);
    // Switch topic so a second hint is rendered too.
    fireEvent.click(screen.getAllByRole('radio')[1]);
    expect(keys.size).toBeGreaterThan(30);
    const missing = [...keys].filter((k) => !(k in es));
    expect(missing).toEqual([]);
  });
});
