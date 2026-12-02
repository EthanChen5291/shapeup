// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';

import HowItWorksReel, { BURST_PICK, CELEBRATIONS, FinaleCelebration, REEL_LOOKS, ReelBurst } from './HowItWorksReel';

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
    expect(REEL_LOOKS[0]).toMatchObject({ clip: 'face1k', label: 'Side part', message: 'Give me a clean side part' });
    expect(REEL_LOOKS[21]).toMatchObject({ clip: 'face1a', label: 'Straight part', message: 'Straight middle part' });
    expect(REEL_LOOKS[22]).toMatchObject({ clip: 'face1y', label: 'Buzz cut', message: 'Buzz it all off' });
    expect(REEL_LOOKS[23]).toMatchObject({ clip: 'face1r', label: 'Curly middle part', message: 'Actually, a curly middle part' });
    expect(REEL_LOOKS.map((l) => l.label)).toContain('Bro flow');
    expect(REEL_LOOKS.map((l) => l.label)).not.toContain('Mullet');
    expect(REEL_LOOKS.map((l) => l.label)).not.toContain('Ponytail'); // it read as long loose hair, not a ponytail
    expect(REEL_LOOKS.find((l) => l.label === 'Bro flow')!.message).toBe('Swept back bro flow');
    // No request has a comma after the hairstyle: what describes it comes first ("Swept back bro flow").
    for (const look of REEL_LOOKS) if (look.label !== 'Curly middle part') expect(look.message, look.label).not.toContain(',');
    for (const key of ['clip', 'label', 'message'] as const) expect(new Set(REEL_LOOKS.map((l) => l[key])).size).toBe(24);
    expect(REEL_LOOKS.map((l) => l.clip)).not.toContain('face1e');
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
    expect(newest.querySelector('.reel-line__t')!.textContent).toContain('Curly middle part');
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
    // The still is the end state: sent, delivered, with the rays that burst from the finale.
    expect(stage.hasAttribute('data-sent')).toBe(true);
    expect(stage.style.getPropertyValue('--out')).toBe('1');
    expect(stage.querySelector('.reel-canvas .reel-delivered')!.textContent).toBe('Delivered');
    expect(stage.querySelectorAll('.reel-finale svg.reel-rays g.reel-ray')).toHaveLength(4);
    // Three streamers over the burst, each one flat colour: a path a hundred long (its dot is part of the path's dash pattern, not a shape of its own).
    const waves = [...stage.querySelectorAll<SVGGElement>('.reel-rays g.reel-wave')];
    expect(waves).toHaveLength(3);
    for (const wave of waves) {
      expect(wave.querySelector('path')?.getAttribute('pathLength')).toBe('100');
      expect(wave.querySelectorAll('path')).toHaveLength(1);
      expect(wave.querySelectorAll('circle')).toHaveLength(0);
      expect(wave.style.color).not.toBe('');
      // Only its length along the path is animated (in CSS): nothing reshapes the path itself.
      expect(wave.getAttribute('style')).not.toContain('path(');
    }
    expect(new Set(waves.map((wave) => wave.style.color)).size).toBe(3);
  });

  it('winds each streamer round its white stroke: the same piece is drawn behind the strokes too, and each copy is masked to its own stretches of the path', () => {
    const { container } = render(<HowItWorksReel />);
    const burst = container.querySelector('.reel-finale svg.reel-rays')!;
    expect(burst.getAttribute('data-shape')).toBe('drawn');
    expect(burst.getAttribute('data-motion')).toBe('current');
    const fronts = [...burst.querySelectorAll<SVGGElement>('g.reel-wave')];
    const backs = [...burst.querySelectorAll<SVGGElement>('g.reel-under')];
    expect(backs).toHaveLength(3);
    const rays = [...burst.querySelectorAll('g.reel-ray')];
    const after = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    // Painted in this order: the copies behind, the white strokes, the copies in front.
    for (const back of backs) for (const ray of rays) expect(after(back, ray)).toBe(true);
    for (const ray of rays) for (const front of fronts) expect(after(ray, front)).toBe(true);
    const stretches = (mask: Element) => [...mask.querySelectorAll('path')].map((path) => {
      const [, from, length] = path.getAttribute('stroke-dasharray')!.split(' ').map(Number);
      return [from, from + length];
    });
    backs.forEach((back, i) => {
      const front = fronts[i];
      // The same streamer: same path, colour, beat and drift, so the two copies move as one.
      expect(back.querySelector('path')!.getAttribute('d')).toBe(front.querySelector('path')!.getAttribute('d'));
      expect(back.getAttribute('style')).toBe(front.getAttribute('style'));
      // Each copy is masked on a group inside the one that drifts (so the mask drifts with it).
      const maskOf = (copy: Element) => {
        const inner = copy.querySelector('g[mask]')!;
        expect(inner.parentElement).toBe(copy);
        return burst.querySelector(`mask#${inner.getAttribute('mask')!.slice(5, -1)}`)!;
      };
      const behind = maskOf(back), infront = maskOf(front);
      expect(behind).not.toBe(infront);
      // In front: everything (a white sheet) but the stretches that go behind, cut out in black along the same path.
      expect(infront.querySelector('rect')!.getAttribute('fill')).toBe('#fff');
      const cut = stretches(infront);
      expect(cut.length).toBeGreaterThan(0);
      for (const path of infront.querySelectorAll('path')) {
        expect(path.getAttribute('stroke')).toBe('#000');
        expect(path.getAttribute('d')).toBe(front.querySelector('path')!.getAttribute('d'));
        expect(path.getAttribute('pathLength')).toBe('100');
      }
      // Behind: only those stretches, each a little longer at both ends, so the copies overlap where they hand over.
      expect(behind.querySelector('rect')).toBeNull();
      const drawn = stretches(behind);
      expect(drawn).toHaveLength(cut.length);
      drawn.forEach(([from, to], k) => {
        expect(from).toBeLessThan(cut[k][0]);
        expect(to).toBeGreaterThan(cut[k][1]);
        expect(cut[k][0]).toBeGreaterThan(0);
        expect(cut[k][1]).toBeLessThan(100); // some of every streamer stays in front: it goes round the stroke, not under all of it
      });
    });
  });

  it('can draw the streamers on top (no copies behind, no masks) or in three weights, and bring them in by another motion', () => {
    const flat = render(<ReelBurst shape="flat" />).container.querySelector('svg.reel-rays')!;
    expect(flat.getAttribute('data-shape')).toBe('flat');
    expect(flat.querySelectorAll('g.reel-under')).toHaveLength(0);
    expect(flat.querySelectorAll('mask')).toHaveLength(0);
    expect(flat.querySelectorAll('g.reel-wave')).toHaveLength(3);
    expect(flat.querySelectorAll('g[mask]')).toHaveLength(0);
    // (The first motion lives in globals.css: no style of its own.)
    expect(flat.querySelector('style')).toBeNull();

    const weights = render(<ReelBurst shape="weights" motion="snap-short" />).container.querySelector('svg.reel-rays')!;
    const widths = [...weights.querySelectorAll<SVGGElement>('g.reel-wave')].map((g) => Number(g.style.getPropertyValue('--w')));
    expect(widths).toEqual([1.45, 0.95, 0.7]);
    expect(weights.querySelectorAll('g.reel-under')).toHaveLength(3); // still wound round
    expect(weights.getAttribute('data-motion')).toBe('snap-short');
    expect(weights.querySelector('style')!.textContent).toContain('@keyframes reel-wave-snap-short');
  });

  it('ends on the closing line with its last word in a box of its own, and the streamers beside it', () => {
    const { container } = render(<FinaleCelebration text="Say hello to your token for success." />);
    const line = container.querySelector('.reel-finale__line')!;
    expect(line.textContent).toBe('Say hello to your token for success.');
    expect(line.querySelector('.reel-finale__last')!.textContent).toBe('success.');
    expect(container.querySelector('svg.reel-rays')).not.toBeNull();
    expect(container.querySelector('svg.reel-accent')).toBeNull();
  });

  it('can celebrate with one of the concepts instead, drawn on the last word (and then no streamers)', () => {
    const { container } = render(<FinaleCelebration text="Saluda a tu token del éxito." concept="circle" lab />);
    expect(container.querySelector('.reel-finale__line')!.textContent).toBe('Saluda a tu token del éxito.');
    const last = container.querySelector('.reel-finale__last')!;
    expect(last.firstChild!.textContent).toBe('éxito.');
    expect(last.querySelector('svg.reel-accent')!.getAttribute('data-accent')).toBe('circle');
    expect(container.querySelector('svg.reel-rays')).toBeNull();
    // Its styles are beside the line, not in it.
    expect(container.querySelector('.reel-finale__line style')).toBeNull();
    expect([...container.querySelectorAll('style')].some((st) => st.textContent!.includes('data-accent="circle"'))).toBe(true);
    // Every celebration is listed for the lab: the streamers first, then each concept once.
    expect(CELEBRATIONS[0].id).toBe('streamers');
    expect(new Set(CELEBRATIONS.map((c) => c.id)).size).toBe(CELEBRATIONS.length);
  });

  it('in development shows the pick made in the burst lab (localStorage), except in the lab\'s own previews', () => {
    // A fresh in-memory store (Node's own global localStorage is undefined here and shadows jsdom's).
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, String(v)); },
      removeItem: (k: string) => { store.delete(k); },
      clear: () => store.clear(),
    });
    localStorage.setItem(BURST_PICK, JSON.stringify({ shape: 'flat', motion: 'two-beat' }));
    try {
      localStorage.setItem(BURST_PICK, JSON.stringify({ concept: 'streamers', shape: 'flat', motion: 'two-beat' }));
      const page = render(<FinaleCelebration text="Say hello to your token for success." />).container;
      expect(page.querySelector('svg.reel-rays')!.getAttribute('data-shape')).toBe('flat');
      expect(page.querySelector('svg.reel-rays')!.getAttribute('data-motion')).toBe('two-beat');
      cleanup();
      localStorage.setItem(BURST_PICK, JSON.stringify({ concept: 'pop' }));
      const popped = render(<FinaleCelebration text="Say hello to your token for success." />).container;
      expect(popped.querySelector('svg.reel-accent')!.getAttribute('data-accent')).toBe('pop');
      cleanup();
      const preview = render(<FinaleCelebration text="Say hello to your token for success." concept="streamers" shape="weights" motion="snap" lab />).container;
      expect(preview.querySelector('svg.reel-rays')!.getAttribute('data-shape')).toBe('weights');
      expect(preview.querySelector('svg.reel-accent')).toBeNull();
      cleanup();
      // A pick that names nothing known falls back to the streamers, drawn and brought in as now.
      localStorage.setItem(BURST_PICK, JSON.stringify({ concept: 'nope', shape: 'nope', motion: 'nope' }));
      const odd = render(<FinaleCelebration text="Say hello to your token for success." />).container.querySelector('svg.reel-rays')!;
      expect(odd.getAttribute('data-shape')).toBe('drawn');
      expect(odd.getAttribute('data-motion')).toBe('current');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('is not yet sent at the start: no data-sent, --out 0, but Delivered and the rays are in the markup', () => {
    const { container } = render(<HowItWorksReel />);
    const stage = container.querySelector('.reel-stage') as HTMLElement;
    expect(stage.hasAttribute('data-sent')).toBe(false);
    expect(stage.style.getPropertyValue('--out')).toBe('0');
    expect(stage.querySelector('.reel-delivered')!.textContent).toBe('Delivered');
    expect(stage.querySelectorAll('.reel-ray')).toHaveLength(4);
  });
});
