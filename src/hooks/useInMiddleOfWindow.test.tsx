// @vitest-environment jsdom
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { useInMiddleOfWindow } from './useInMiddleOfWindow';

function Button() {
  const ref = useRef<HTMLButtonElement>(null);
  const lit = useInMiddleOfWindow(ref);
  return <button ref={ref} data-lit={lit ? '' : undefined} />;
}

let seen: (entries: { isIntersecting: boolean }[]) => void = () => {};
let options: IntersectionObserverInit | undefined;
const disconnect = vi.fn();
const device = (hover: boolean) => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(hover: none)' ? !hover : false, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('IntersectionObserver', class { constructor(cb: typeof seen, o?: IntersectionObserverInit) { seen = cb; options = o; } observe() {} disconnect = disconnect; });
};
afterEach(() => { cleanup(); vi.unstubAllGlobals(); disconnect.mockClear(); options = undefined; seen = () => {}; });

describe('useInMiddleOfWindow', () => {
  it('on a device that cannot hover, is true while the element is in the middle 70% of the window, and false once it leaves', () => {
    device(false);
    const { container, unmount } = render(<Button />);
    const button = container.querySelector('button')!;
    expect(options?.rootMargin).toBe('-15% 0px -15% 0px'); // 15% off the top and the bottom: the middle 70%
    expect(options?.threshold).toBe(0.9);
    expect(button.hasAttribute('data-lit')).toBe(false);
    act(() => seen([{ isIntersecting: true }]));
    expect(button.hasAttribute('data-lit')).toBe(true);
    act(() => seen([{ isIntersecting: false }]));
    expect(button.hasAttribute('data-lit')).toBe(false);
    unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  it('told to stay: once it has been in the middle that long it stays true for good and stops watching; passed through sooner, it goes false again', () => {
    vi.useFakeTimers();
    device(false);
    function Stay() { const ref = useRef<HTMLButtonElement>(null); const lit = useInMiddleOfWindow(ref, 0.7, 450); return <button ref={ref} data-lit={lit ? '' : undefined} />; }
    const { container } = render(<Stay />);
    const button = container.querySelector('button')!;
    act(() => seen([{ isIntersecting: true }]));
    act(() => { vi.advanceTimersByTime(300); });
    act(() => seen([{ isIntersecting: false }])); // scrolled past before it had lit all the way
    expect(button.hasAttribute('data-lit')).toBe(false);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(disconnect).not.toHaveBeenCalled(); // still watching
    act(() => seen([{ isIntersecting: true }]));
    act(() => { vi.advanceTimersByTime(460); });
    expect(disconnect).toHaveBeenCalledTimes(1);
    act(() => seen([{ isIntersecting: false }])); // whatever is said after, it stays
    expect(button.hasAttribute('data-lit')).toBe(true);
    vi.useRealTimers();
  });

  it('with a mouse it watches nothing and is never true', () => {
    device(true);
    const { container } = render(<Button />);
    expect(options).toBeUndefined();
    expect(container.querySelector('button')!.hasAttribute('data-lit')).toBe(false);
  });
});
