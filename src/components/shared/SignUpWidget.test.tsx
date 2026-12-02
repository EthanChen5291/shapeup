// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const authenticateWithRedirect = vi.fn();

vi.mock('@clerk/nextjs', () => ({ useUser: () => ({ isSignedIn: false }) }));
vi.mock('@clerk/nextjs/legacy', () => ({
  useSignIn: () => ({ signIn: { authenticateWithRedirect } }),
  useSignUp: () => ({ signUp: {}, setActive: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

import SignUpWidget, { appleSignInShown } from './SignUpWidget';

beforeEach(() => {
  authenticateWithRedirect.mockReset();
  authenticateWithRedirect.mockResolvedValue(undefined);
  vi.stubEnv('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'pk_test_x');
  vi.stubEnv('NODE_ENV', 'development');
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

function assertSocialFirst() {
  const google = screen.getByRole('button', { name: /Continue with Google/ });
  const apple = screen.getByRole('button', { name: /Continue with Apple/ });
  const or = screen.getByText('or');
  const email = screen.getByPlaceholderText('Enter your email');
  expect(follows(google, apple)).toBe(true);
  expect(follows(apple, or)).toBe(true);
  expect(follows(or, email)).toBe(true);
  return { email };
}

describe('SignUpWidget start step', () => {
  it('orders Google, Apple, "or", email input, then the email button', () => {
    render(<SignUpWidget onEnter={() => {}} />);
    const { email } = assertSocialFirst();
    expect(follows(email, screen.getByRole('button', { name: /Continue with email/ }))).toBe(true);
  });

  it('labels the email input and drops the old placeholder', () => {
    const { container } = render(<SignUpWidget onEnter={() => {}} />);
    const input = screen.getByRole('textbox', { name: 'Email' });
    expect(input).toHaveProperty('placeholder', 'Enter your email');
    expect(input.getAttribute('type')).toBe('email');
    expect(container.innerHTML).not.toContain('bobthebuilder');
  });

  it('large variant is social-first with the same placeholder', () => {
    const { container } = render(<SignUpWidget large onEnter={() => {}} />);
    assertSocialFirst();
    expect(screen.getByPlaceholderText('Enter your email')).toBeTruthy();
    expect(container.innerHTML).not.toContain('bobthebuilder');
  });

  it('legal note is sans, not mono, at 12px in the small variant', () => {
    const { container } = render(<SignUpWidget onEnter={() => {}} />);
    const note = container.querySelector('.signup-legal-note') as HTMLElement;
    expect(note.className).not.toContain('font-mono');
    expect(note.className).toContain('font-sans');
    expect(note.style.fontSize).toBe('12px');
  });

  it('sets the social buttons at 16px and the "or" between them and the form at 13px in the small variant', () => {
    render(<SignUpWidget onEnter={() => {}} />);
    expect(screen.getByRole('button', { name: /Continue with Google/ }).style.fontSize).toBe('16px');
    expect(screen.getByText('or').style.fontSize).toBe('13px');
  });

  it('is set in Hanken Grotesk: the card re-points the app\'s sans to it, unless a face is being tried in its place', () => {
    const { container } = render(<SignUpWidget onEnter={() => {}} />);
    const card = container.querySelector('.signup-card') as HTMLElement;
    expect(card.style.getPropertyValue('--font-dmsans')).toBe('var(--signup-font, var(--font-hanken), system-ui, sans-serif)');
    // Everything in the card asks for that variable: the buttons through .font-sans, the note too.
    expect(card.querySelector('.social-signin-btn')!.className).toContain('font-sans');
    expect(card.querySelector('.signup-legal-note')!.className).toContain('font-sans');
  });

  it('legal note names the Terms and Privacy Policy (linked) and the promotional emails, with no "free to start" line', () => {
    const { container } = render(<SignUpWidget onEnter={() => {}} />);
    const note = container.querySelector('.signup-legal-note') as HTMLElement;
    expect(note.textContent).toBe("By continuing, you acknowledge ShapeUp's Terms and Privacy Policy and agree to get occasional promotional emails and notices.");
    expect([...note.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Terms', '/terms'], ['Privacy Policy', '/privacy']]);
    expect(container.textContent).not.toMatch(/Free to start|No credit card/);
  });
});

describe('appleSignInShown', () => {
  it('is hidden in production unless NEXT_PUBLIC_APPLE_SIGN_IN is on', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_APPLE_SIGN_IN', '');
    expect(appleSignInShown()).toBe(false);
    render(<SignUpWidget onEnter={() => {}} />);
    expect(screen.queryByRole('button', { name: /Continue with Apple/ })).toBeNull();
  });

  it('is shown when the env var is on', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_APPLE_SIGN_IN', 'on');
    expect(appleSignInShown()).toBe(true);
    render(<SignUpWidget onEnter={() => {}} />);
    expect(screen.getByRole('button', { name: /Continue with Apple/ })).toBeTruthy();
  });

  it('is shown in development', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('NEXT_PUBLIC_APPLE_SIGN_IN', '');
    expect(appleSignInShown()).toBe(true);
  });
});

describe('OAuth buttons', () => {
  it('Apple and Google start the redirect with their strategy', async () => {
    render(<SignUpWidget onEnter={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Continue with Apple/ }));
    await waitFor(() => expect(authenticateWithRedirect).toHaveBeenCalledWith(
      expect.objectContaining({ strategy: 'oauth_apple', redirectUrl: '/sso-callback' })));
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/ }));
    await waitFor(() => expect(authenticateWithRedirect).toHaveBeenLastCalledWith(
      expect.objectContaining({ strategy: 'oauth_google', redirectUrl: '/sso-callback' })));
  });

  it('shows the Clerk error message when the redirect rejects', async () => {
    authenticateWithRedirect.mockRejectedValue({ errors: [{ message: 'nope' }] });
    render(<SignUpWidget onEnter={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Continue with Apple/ }));
    expect(await screen.findByText('nope')).toBeTruthy();
  });

  it('falls back to a provider-specific message', async () => {
    authenticateWithRedirect.mockRejectedValue({});
    render(<SignUpWidget onEnter={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Continue with Apple/ }));
    expect(await screen.findByText('Apple sign-in failed')).toBeTruthy();
  });
});
