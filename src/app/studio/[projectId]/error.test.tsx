// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('@/lib/i18n', () => ({ useT: () => (s: string) => s }));

import StudioError from './error';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('the studio when a cut cannot be opened', () => {
  it('says so in plain words and offers the way back to the visitor\'s cuts first, then a retry', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reset = vi.fn();
    render(<StudioError error={new Error('ArgumentValidationError: not a valid id')} reset={reset} />);
    expect(screen.getByRole('heading', { level: 1, name: "We couldn't open that cut" })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to my cuts' })).toHaveAttribute('href', '/dashboard');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reset).toHaveBeenCalledTimes(1);
    // The raw error is for the console, never the page.
    expect(document.body.textContent).not.toContain('ArgumentValidationError');
  });
});
