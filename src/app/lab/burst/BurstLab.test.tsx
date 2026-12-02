// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import BurstLab from './BurstLab';
import { BURST_PICK, CELEBRATIONS } from '@/components/HowItWorksReel';
import { BURST_MOTIONS } from '@/lib/burstMotion';

beforeEach(() => {
  // A fresh in-memory store (Node's own global localStorage is undefined here and shadows jsdom's).
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => store.clear(),
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the burst lab', () => {
  it('shows every celebration as a finale that is sent, the streamers first, each with its label', () => {
    const { container } = render(<BurstLab />);
    const cards = [...container.querySelectorAll('[data-section="concepts"] .burst-lab__card')];
    expect(cards.map((c) => c.getAttribute('data-option'))).toEqual(CELEBRATIONS.map((c) => c.id));
    expect(cards.map((c) => c.querySelector('figcaption strong')!.textContent)).toEqual(CELEBRATIONS.map((c) => c.label));
    for (const card of cards) {
      expect(card.querySelector('.reel-stage')!.hasAttribute('data-sent')).toBe(true);
      expect(card.querySelector('.reel-finale__line')!.textContent).toBe('Say hello to your token for success.');
    }
    expect(cards[0].querySelector('svg.reel-rays')).not.toBeNull();
    for (const card of cards.slice(1)) expect(card.querySelector('svg.reel-accent')!.getAttribute('data-accent')).toBe(card.getAttribute('data-option'));
  });

  it('shows the streamers in every motion, drawn the chosen way', () => {
    const { container } = render(<BurstLab />);
    const cards = () => [...container.querySelectorAll('[data-section="motions"] .burst-lab__card')];
    expect(cards().map((c) => c.getAttribute('data-option'))).toEqual(BURST_MOTIONS.map((m) => m.id));
    for (const card of cards()) expect(card.querySelector('svg.reel-rays')!.getAttribute('data-motion')).toBe(card.getAttribute('data-option'));
    const shapes = () => new Set(cards().map((c) => c.querySelector('svg.reel-rays')!.getAttribute('data-shape')));
    expect(shapes()).toEqual(new Set(['drawn']));
    fireEvent.click(screen.getByRole('button', { name: 'On top' }));
    expect(shapes()).toEqual(new Set(['flat']));
  });

  it('puts a card on the page (localStorage), says so, and can put the page back to its default', () => {
    const { container } = render(<BurstLab />);
    const trio = container.querySelector('[data-section="concepts"] .burst-lab__card[data-option="trio"]')!;
    fireEvent.click(trio.querySelector('figcaption button')!);
    expect(JSON.parse(localStorage.getItem(BURST_PICK)!)).toEqual({ concept: 'trio' });
    expect(trio.querySelector('figcaption button')!.textContent).toBe('On the page');
    fireEvent.click(screen.getByRole('button', { name: 'Three weights' }));
    const twoBeat = container.querySelector('[data-section="motions"] .burst-lab__card[data-option="two-beat"]')!;
    fireEvent.click(twoBeat.querySelector('figcaption button')!);
    expect(JSON.parse(localStorage.getItem(BURST_PICK)!)).toEqual({ concept: 'streamers', shape: 'weights', motion: 'two-beat' });
    expect(container.querySelectorAll('[aria-pressed="true"]').length).toBeGreaterThan(0);
    expect(container.querySelector('[data-section="concepts"] .burst-lab__card[data-option="trio"] figcaption button')!.textContent).toBe('Use on the page');
    fireEvent.click(screen.getByRole('button', { name: 'Page back to its default' }));
    expect(localStorage.getItem(BURST_PICK)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Page back to its default' })).toBeNull();
  });
});
