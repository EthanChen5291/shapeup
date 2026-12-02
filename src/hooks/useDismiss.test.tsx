// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { createRef } from 'react';
import { useEscapeKey, useOutsidePointerDown } from './useDismiss';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

const press = (key: string) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
const pointerDownOn = (el: Element) => el.dispatchEvent(new Event('pointerdown', { bubbles: true }));

describe('useEscapeKey', () => {
  it('fires on Escape', () => {
    const fn = vi.fn();
    renderHook(() => useEscapeKey(fn));
    press('Escape');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('ignores other keys', () => {
    const fn = vi.fn();
    renderHook(() => useEscapeKey(fn));
    press('Enter');
    expect(fn).not.toHaveBeenCalled();
  });

  it('does not listen while inactive', () => {
    const fn = vi.fn();
    renderHook(() => useEscapeKey(fn, false));
    press('Escape');
    expect(fn).not.toHaveBeenCalled();
  });

  it('removes the listener on unmount', () => {
    const fn = vi.fn();
    const { unmount } = renderHook(() => useEscapeKey(fn));
    unmount();
    press('Escape');
    expect(fn).not.toHaveBeenCalled();
  });

  it('calls the latest handler', () => {
    const a = vi.fn();
    const b = vi.fn();
    const { rerender } = renderHook(({ fn }) => useEscapeKey(fn), { initialProps: { fn: a } });
    rerender({ fn: b });
    press('Escape');
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
  });
});

describe('useOutsidePointerDown', () => {
  const setup = () => {
    const inside = document.createElement('div');
    const other = document.createElement('div');
    const outside = document.createElement('div');
    document.body.append(inside, other, outside);
    const insideRef = createRef<HTMLElement>() as { current: HTMLElement | null };
    const otherRef = createRef<HTMLElement>() as { current: HTMLElement | null };
    insideRef.current = inside;
    otherRef.current = other;
    return { inside, other, outside, insideRef, otherRef };
  };

  it('fires for a pointerdown outside', () => {
    const { outside, insideRef } = setup();
    const fn = vi.fn();
    renderHook(() => useOutsidePointerDown(insideRef, fn));
    pointerDownOn(outside);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('does not fire inside', () => {
    const { inside, insideRef } = setup();
    const fn = vi.fn();
    renderHook(() => useOutsidePointerDown(insideRef, fn));
    pointerDownOn(inside);
    expect(fn).not.toHaveBeenCalled();
  });

  it('treats every ref as inside', () => {
    const { inside, other, outside, insideRef, otherRef } = setup();
    const fn = vi.fn();
    renderHook(() => useOutsidePointerDown([insideRef, otherRef], fn));
    pointerDownOn(inside);
    pointerDownOn(other);
    expect(fn).not.toHaveBeenCalled();
    pointerDownOn(outside);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('does not listen while inactive and cleans up on unmount', () => {
    const { outside, insideRef } = setup();
    const fn = vi.fn();
    renderHook(() => useOutsidePointerDown(insideRef, fn, false));
    pointerDownOn(outside);
    expect(fn).not.toHaveBeenCalled();
    const g = vi.fn();
    const { unmount } = renderHook(() => useOutsidePointerDown(insideRef, g));
    unmount();
    pointerDownOn(outside);
    expect(g).not.toHaveBeenCalled();
  });
});
