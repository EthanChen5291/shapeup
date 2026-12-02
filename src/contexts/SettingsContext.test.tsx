// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEffect } from 'react';
import { cleanup, render } from '@testing-library/react';

let pathname = '/';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));
vi.mock('convex/react', () => ({ useQuery: () => null, useMutation: () => vi.fn().mockResolvedValue(null) }));
vi.mock('@convex/_generated/api', () => ({ api: { users: { getMe: 'getMe', updateSettings: 'updateSettings' } } }));
vi.mock('@/lib/settingsTransitions', () => ({ runLanguageMist: (fn: () => void) => fn(), runThemeTransition: (fn: () => void) => fn() }));

import { SettingsProvider } from './SettingsContext';

const isDark = () => document.documentElement.classList.contains('dark');

// (This jsdom has no localStorage of its own: a plain in-memory one stands in.)
const stored = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => { stored.set(k, v); },
  removeItem: (k: string) => { stored.delete(k); },
  clear: () => stored.clear(),
});

/** What a page sees of the theme in its own first effect, which runs before its parent's effects do. */
function Page({ seen }: { seen: boolean[] }) {
  useEffect(() => { seen.push(isDark()); });
  return null;
}

afterEach(() => {
  cleanup();
  document.documentElement.classList.remove('dark');
  stored.clear();
  pathname = '/';
});

describe('SettingsProvider: the theme on the way from one route to another', () => {
  // The provider sits above every page. If it set the class in a plain effect, the page
  // would already have painted once in the other theme: its own effects run first.
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));

  it('the dark app route is dark before the page has painted, coming from the light landing page', () => {
    const seen: boolean[] = [];
    pathname = '/';
    const { rerender } = render(<SettingsProvider><Page seen={seen} /></SettingsProvider>);
    expect(isDark()).toBe(false); // the landing page is light whatever the stored theme
    pathname = '/dashboard';
    rerender(<SettingsProvider><Page seen={seen} /></SettingsProvider>);
    expect(seen).toEqual([false, true]);
    expect(isDark()).toBe(true);
  });

  it('and back: the landing page is light before it has painted, coming from the dark app', () => {
    const seen: boolean[] = [];
    pathname = '/dashboard';
    const { rerender } = render(<SettingsProvider><Page seen={seen} /></SettingsProvider>);
    pathname = '/';
    rerender(<SettingsProvider><Page seen={seen} /></SettingsProvider>);
    expect(seen).toEqual([true, false]);
  });

  it('a stored light theme keeps the app route light', () => {
    stored.set('shapeup_settings', JSON.stringify({ theme: 'light' }));
    pathname = '/dashboard';
    render(<SettingsProvider><Page seen={[]} /></SettingsProvider>);
    expect(isDark()).toBe(false);
  });
});
