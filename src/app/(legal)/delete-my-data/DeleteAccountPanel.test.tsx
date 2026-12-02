// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const auth = vi.hoisted(() => ({ isSignedIn: true as boolean | undefined }));
vi.mock('@clerk/nextjs', () => ({ useUser: () => auth }));
// (The sign-in card is its own component, with its own tests: here, only that it is put in the box, and how.)
vi.mock('@/components/shared/SignUpWidget', () => ({
  default: (props: { large?: boolean; redirectUrlComplete?: string; focusEmail?: boolean }) => (
    <div data-testid="sign-in-card" data-large={String(props.large)} data-back={props.redirectUrlComplete} data-focus={String(props.focusEmail)} />
  ),
}));

import { DeleteAccountPanel } from './DeleteAccountPanel';

const button = () => screen.getByRole('button', { name: /Delete my account and data|Deleting/ }) as HTMLButtonElement;
const field = () => screen.getByLabelText('Type DELETE to confirm') as HTMLInputElement;

beforeEach(() => { auth.isSignedIn = true; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('DeleteAccountPanel', () => {
  it('has a visible label on its field, and the button waits for the word, typed exactly', () => {
    render(<DeleteAccountPanel />);
    expect(screen.getByRole('heading', { level: 2, name: 'Delete account and data' })).toBeTruthy();
    expect(button().disabled).toBe(true);
    fireEvent.change(field(), { target: { value: 'delete' } });
    expect(button().disabled).toBe(true);
    fireEvent.change(field(), { target: { value: 'DELETE' } });
    expect(button().disabled).toBe(false);
  });

  it('signed out, it says to sign in first, has the sign-in card in the box, and cannot be pressed even with the word typed', () => {
    auth.isSignedIn = false;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { container } = render(<DeleteAccountPanel />);
    expect(screen.getByText('Sign in first so ShapeUp can identify which account to delete.')).toBeTruthy();
    // The card is inside the box, after the line that says why; signing in comes back to this page, and it does not take the focus.
    const card = screen.getByTestId('sign-in-card');
    expect(container.querySelector('.legal-delete .legal-delete__signin')!.contains(card)).toBe(true);
    expect(card.previousElementSibling!.className).toBe('legal-delete__note');
    expect([card.dataset.large, card.dataset.back, card.dataset.focus]).toEqual(['true', '/delete-my-data', 'false']);
    fireEvent.change(field(), { target: { value: 'DELETE' } });
    expect(button().disabled).toBe(true);
    fireEvent.click(button());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('signed in, or while that is still being found out, there is no sign-in card and no line about signing in', () => {
    for (const state of [true, undefined]) {
      auth.isSignedIn = state;
      const { unmount } = render(<DeleteAccountPanel />);
      expect(screen.queryByTestId('sign-in-card'), String(state)).toBeNull();
      expect(screen.queryByText(/Sign in first/)).toBeNull();
      unmount();
    }
  });

  it('pressed, it asks the server once and says what happened', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetchMock);
    render(<DeleteAccountPanel />);
    expect(screen.getByRole('status', { hidden: true }).hidden).toBe(true); // nothing said yet
    fireEvent.change(field(), { target: { value: 'DELETE' } });
    fireEvent.click(button());
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/deletion request was processed/));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/account/delete', { method: 'POST' });
  });

  it('a refusal from the server is shown in its own words', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({ error: 'Not signed in.' }) })));
    render(<DeleteAccountPanel />);
    fireEvent.change(field(), { target: { value: 'DELETE' } });
    fireEvent.click(button());
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Not signed in.'));
    expect(button().disabled).toBe(false); // and it can be tried again
  });
});
