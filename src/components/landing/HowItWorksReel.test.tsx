// @vitest-environment jsdom
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';

import HowItWorksReel, { FinaleCelebration, REEL_LOOKS } from './HowItWorksReel';

function stubMatchMedia(reduced: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('prefers-reduced-motion') ? reduced : false,
    media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  }));
}

/** jsdom has no object URLs: give it some for a test (afterEach takes them away again). */
function stubBlobUrls() {
  Object.assign(URL, { createObjectURL: () => 'blob:clip', revokeObjectURL: () => {} });
}

beforeEach(() => {
  // jsdom has no video playback and no IntersectionObserver (so the reel never starts: it stays on its first frame).
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.stubGlobal('fetch', undefined); // no clips are fetched in jsdom
  stubMatchMedia(false);
});
afterEach(() => { cleanup(); delete (URL as Partial<typeof URL>).createObjectURL; delete (URL as Partial<typeof URL>).revokeObjectURL; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('HowItWorksReel', () => {
  it('by default is the scroll demo: a tall section, no lines yet, the box down, a cue that is not lit, twenty-four ticks', () => {
    const { container } = render(<HowItWorksReel />);
    const section = container.querySelector('section.reel') as HTMLElement;
    expect(section.getAttribute('data-mode')).toBe('scroll');
    expect(section.getAttribute('data-style')).toBe('studio');
    expect(parseFloat(section.style.height.replace(/[^\d.]/g, ''))).toBeGreaterThan(200);
    expect(section.style.height).toMatch(/vh/);
    const stage = section.querySelector('.reel-pin > .reel-stage')!;
    expect(stage.getAttribute('role')).toBe('img');
    expect(stage.getAttribute('aria-label')).toMatch(/^Demo: /);
    const clips = [...stage.querySelectorAll<HTMLVideoElement>('video.reel-clip')];
    expect(clips).toHaveLength(25);
    for (const c of clips) expect(c.getAttribute('poster')).toMatch(/\.jpg$/);
    expect(stage.querySelectorAll('.reel-line')).toHaveLength(0);
    expect((stage.querySelector('.reel-boxwrap') as HTMLElement).style.getPropertyValue('--rise')).toBe('0');
    expect(stage.querySelector('.reel-box__hint')).not.toBeNull();
    const cue = stage.querySelector('.reel-cue')!;
    expect(cue.textContent).toBe('Keep scrolling');
    expect(cue.hasAttribute('data-on')).toBe(false);
    expect(stage.querySelectorAll('.reel-rail > i')).toHaveLength(24);
    expect(stage.querySelector('.reel-pause')).toBeNull();
    expect(container.querySelector('[data-spill-box]')).toBeNull();
    expect(container.querySelector('.reel-lift')).toBeNull();
    // The finale is in the markup but not shown yet.
    const finale = stage.querySelector('.reel-finale')!;
    expect(finale.querySelector('.reel-finale__saved')!.textContent).toBe('Saved');
    expect(finale.querySelector('.reel-finale__line')!.textContent).toBe('Say hello to your token for success.');
    expect(stage.hasAttribute('data-finale')).toBe(false);
    expect(section.getAttribute('data-motion')).toBe('steady');
  });

  it('by default (steady) fetches its clips from /landing_reel, loops them, and shows exactly one, the first', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { asked.push(url); return { blob: async () => new Blob(['x']) }; });
    stubBlobUrls();
    const { container } = render(<HowItWorksReel />);
    await waitFor(() => expect(asked).toHaveLength(25));
    expect(new Set(asked).size).toBe(25);
    for (const url of asked) expect(url).toMatch(/^\/landing_reel\/face1[a-z]?\.mp4$/);
    expect(asked[0]).toBe('/landing_reel/face1.mp4');
    expect(asked).toContain('/landing_reel/face1r.mp4');
    const clips = [...container.querySelectorAll<HTMLVideoElement>('video.reel-clip')];
    expect(clips).toHaveLength(25);
    for (const c of clips) {
      expect(c.loop).toBe(true);
      expect(c.getAttribute('poster')).toMatch(/^\/landing_face1\/face1[a-z]?\.jpg$/);
    }
    const shown = clips.filter((c) => !c.hasAttribute('data-off'));
    expect(shown).toEqual([clips[0]]);
    // The first clip (his own hair) does not bounce in.
    expect(container.querySelectorAll('.reel-clip[data-pop]')).toHaveLength(0);
  });

  it('with the lab\'s spin it reads clips from /landing_face1, does not loop them, and shows the cut on top and the one beneath it', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { asked.push(url); return { blob: async () => new Blob(['x']) }; });
    stubBlobUrls();
    const { container } = render(<HowItWorksReel motion="spin" />);
    await waitFor(() => expect(asked).toHaveLength(25));
    for (const url of asked) expect(url).toMatch(/^\/landing_face1\//);
    const clips = [...container.querySelectorAll<HTMLVideoElement>('video.reel-clip')];
    for (const c of clips) expect(c.loop).toBe(false);
    expect(container.querySelectorAll('.reel-clip[data-pop]')).toHaveLength(0);
    expect(clips.filter((c) => !c.hasAttribute('data-off'))).toEqual([clips[0]]);
  });

  it('is the demo alone: no list of steps under it', () => {
    const { container } = render(<HowItWorksReel />);
    expect(container.querySelector('.reel-steps')).toBeNull();
    expect(container.querySelector('ol')).toBeNull();
    expect(container.children).toHaveLength(1);
    expect(container.firstElementChild!.matches('section.reel')).toBe(true);
    expect(container.textContent).not.toContain('one selfie in.');
  });

  it('has twenty-four distinct looks, from a clean side part to a curly middle part', () => {
    expect(REEL_LOOKS).toHaveLength(24);
    expect(REEL_LOOKS[0]).toMatchObject({ clip: 'face1k', label: 'side part', message: 'give me a clean side part' });
    expect(REEL_LOOKS[21]).toMatchObject({ clip: 'face1a', label: 'straight part', message: 'straight middle part' });
    expect(REEL_LOOKS[22]).toMatchObject({ clip: 'face1y', label: 'buzz cut', message: 'buzz it all off' });
    expect(REEL_LOOKS[23]).toMatchObject({ clip: 'face1r', label: 'curly middle part', message: 'actually, a curly middle part' });
    expect(REEL_LOOKS.map((l) => l.label)).toContain('bro flow');
    expect(REEL_LOOKS.map((l) => l.label)).not.toContain('Mullet');
    expect(REEL_LOOKS.map((l) => l.label)).not.toContain('Ponytail'); // it read as long loose hair, not a ponytail
    expect(REEL_LOOKS.find((l) => l.label === 'bro flow')!.message).toBe('swept back bro flow');
    // No request has a comma after the hairstyle: what describes it comes first ("swept back bro flow").
    for (const look of REEL_LOOKS) if (look.label !== 'curly middle part') expect(look.message, look.label).not.toContain(',');
    for (const key of ['clip', 'label', 'message'] as const) expect(new Set(REEL_LOOKS.map((l) => l[key])).size).toBe(24);
    expect(REEL_LOOKS.map((l) => l.clip)).not.toContain('face1e');
  });

  it('has a blonde curly middle part where the platinum was, the twists early and the afro later, the bro flow and wolf cut swapped, the perm and wavy fringe swapped, and long layers and long straight swapped', () => {
    const at = (label: string) => REEL_LOOKS.findIndex((l) => l.label === label);
    expect(REEL_LOOKS[4]).toMatchObject({ clip: 'face1z', label: 'blonde curls', message: 'blonde curly middle part' });
    expect(REEL_LOOKS.map((l) => l.label)).not.toContain('platinum');
    expect(REEL_LOOKS.map((l) => l.clip)).not.toContain('face1b');
    expect([at('twists'), at('afro')]).toEqual([1, 10]);
    expect([at('bro flow'), at('wolf cut')]).toEqual([5, 9]);
    expect([at('perm'), at('wavy fringe')]).toEqual([11, 15]);
    expect([at('long layers'), at('long straight')]).toEqual([8, 19]);
    // Every clip is there to play (both turns) and to show while it loads (its still).
    for (const { clip } of REEL_LOOKS) {
      for (const file of [`public/landing_reel/${clip}.mp4`, `public/landing_face1/${clip}.mp4`, `public/landing_face1/${clip}.jpg`]) {
        expect(existsSync(join(process.cwd(), file)), file).toBe(true);
      }
    }
  });

  it('takes the motion prop onto data-motion, steady by default', () => {
    expect(render(<HowItWorksReel />).container.querySelector('section.reel')!.getAttribute('data-motion')).toBe('steady');
    cleanup();
    expect(render(<HowItWorksReel motion="spin" />).container.querySelector('section.reel')!.getAttribute('data-motion')).toBe('spin');
    cleanup();
    expect(render(<HowItWorksReel motion="sway" />).container.querySelector('section.reel')!.getAttribute('data-motion')).toBe('sway');
    cleanup();
    expect(render(<HowItWorksReel motion="turntable" />).container.querySelector('section.reel')!.getAttribute('data-motion')).toBe('turntable');
  });

  it('takes the variant prop onto data-style', () => {
    expect(render(<HowItWorksReel variant="gallery" />).container.querySelector('section.reel')!.getAttribute('data-style')).toBe('gallery');
  });

  it('under reduced motion is a still with the finale shown: twenty-four lines, Curly middle part newest, the box risen, no cue, no pause button', () => {
    stubMatchMedia(true);
    const { container } = render(<HowItWorksReel />);
    const section = container.querySelector('section.reel') as HTMLElement;
    expect(section.getAttribute('data-mode')).toBe('still');
    expect(section.style.height).toBe('');
    const lines = [...container.querySelectorAll('.reel-line')];
    expect(lines).toHaveLength(24);
    const newest = lines[lines.length - 1];
    expect(newest.querySelector('.reel-line__t')!.textContent).toContain('curly middle part');
    expect(newest.hasAttribute('data-old')).toBe(false);
    expect(lines.filter((l) => l.hasAttribute('data-old'))).toHaveLength(23);
    const stage = container.querySelector('.reel-stage') as HTMLElement;
    expect(stage.hasAttribute('data-finale')).toBe(true);
    expect(stage.style.getPropertyValue('--fin')).toBe('1');
    expect((container.querySelector('.reel-boxwrap') as HTMLElement).style.getPropertyValue('--rise')).toBe('1');
    expect(container.querySelector('.reel-cue')).toBeNull();
    expect(container.querySelector('.reel-pause')).toBeNull();
    // Steady, under reduced motion: the last clip is the one shown, and it is the only one.
    const clips = [...container.querySelectorAll<HTMLVideoElement>('video.reel-clip')];
    expect(clips.filter((c) => !c.hasAttribute('data-off'))).toEqual([clips[24]]);
    expect(clips[24].hasAttribute('data-pop')).toBe(true);
    expect(stage.querySelector('.reel-finale__saved')!.textContent).toBe('Saved');
    // The still is the end state: sent, delivered, with the celebration on the line's last word.
    expect(stage.hasAttribute('data-sent')).toBe(true);
    expect(stage.style.getPropertyValue('--out')).toBe('1');
    expect(stage.querySelector('.reel-canvas .reel-delivered')!.textContent).toBe('Delivered');
    expect(stage.querySelector('.reel-finale .reel-finale__last svg.reel-accent')).not.toBeNull();
    expect(stage.querySelector('.reel-rays')).toBeNull(); // (the streamers it replaced are gone)
  });

  it('ends on the closing line with its last word in a box of its own, the celebration drawn on it and its styles beside the line', () => {
    const { container } = render(<FinaleCelebration text="Say hello to your token for success." />);
    const line = container.querySelector('.reel-finale__line')!;
    expect(line.textContent).toBe('Say hello to your token for success.');
    const last = line.querySelector('.reel-finale__last')!;
    expect(last.firstChild!.textContent).toBe('success.');
    expect(last.querySelector('svg.reel-accent')!.getAttribute('aria-hidden')).toBe('true');
    expect(line.querySelector('style')).toBeNull();
    expect([...container.querySelectorAll('style')].some((st) => st.textContent!.includes('@keyframes reel-orbit-pop-0'))).toBe(true);
  });

  it('works for a line in any language (the last word is whatever follows the last space)', () => {
    const { container } = render(<FinaleCelebration text="Saluda a tu token del éxito." />);
    expect(container.querySelector('.reel-finale__line')!.textContent).toBe('Saluda a tu token del éxito.');
    expect(container.querySelector('.reel-finale__last')!.firstChild!.textContent).toBe('éxito.');
  });

  it('is not yet sent at the start: no data-sent, --out 0, but Delivered and the celebration are in the markup', () => {
    const { container } = render(<HowItWorksReel />);
    const stage = container.querySelector('.reel-stage') as HTMLElement;
    expect(stage.hasAttribute('data-sent')).toBe(false);
    expect(stage.style.getPropertyValue('--out')).toBe('0');
    expect(stage.querySelector('.reel-delivered')!.textContent).toBe('Delivered');
    expect(stage.querySelectorAll('.reel-accent')).toHaveLength(1);
  });
});
