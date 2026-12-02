// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import MessageThread, { CURSOR_FACES, CUT_STRIP, GLAD_STRIP, GLOOM_STRIP } from './MessageThread';

const SENT = 'you describe it.';
const RECEIVED = 'your barber hears something different...';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('MessageThread', () => {
  it('renders both texts as plain bubbles: sent on the right row, received on the left row', () => {
    const { container } = render(<MessageThread sent={SENT} received={RECEIVED} />);
    expect(container.querySelector('.msg-row--sent > .msg.msg--sent')?.textContent).toBe(SENT);
    const received = container.querySelector('.msg-row--received > .msg.msg--received')!;
    expect(received.textContent).toBe(RECEIVED);
    // Plain text now: no per-letter boxes, no screen-reader duplicate, no crumpled note.
    expect(received.children).toHaveLength(0);
    expect(container.querySelector('.crumpled-note, .crumpled-note__letter, .sr-only')).toBeNull();
  });

  it('is simply at rest when IntersectionObserver is missing', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const { container } = render(<MessageThread sent={SENT} received={RECEIVED} />);
    expect(container.querySelector('.msg-thread')!.getAttribute('data-state')).toBe('rest');
  });

  it('is at rest when motion is reduced, even with IntersectionObserver', () => {
    class IO { observe = vi.fn(); disconnect = vi.fn(); }
    vi.stubGlobal('IntersectionObserver', IO);
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
    const { container } = render(<MessageThread sent={SENT} received={RECEIVED} />);
    expect(container.querySelector('.msg-thread')!.getAttribute('data-state')).toBe('rest');
  });

  it('without doodles the markup is just the two bubbles', () => {
    const { container } = render(<MessageThread sent={SENT} received={RECEIVED} />);
    const root = container.querySelector('.msg-thread')!;
    expect(root.classList.contains('msg-thread--doodles')).toBe(false);
    expect(container.querySelector('.doodle')).toBeNull();
  });

  describe('the cursor and the cut', () => {
    it('the client can be picked up: he and the cursor sit in one dragged box, with no cursor showing and no cut by default', () => {
      const { container } = render(<MessageThread sent="a" received="b" doodles stage={8} />);
      const drag = container.querySelector('.doodle--me > .doodle__drag')!;
      expect(drag.getAttribute('data-cut')).toBe('false');
      expect(drag.querySelector('.doodle__who .doodle__bounce .doodle__before')).not.toBeNull();
      const cursor = drag.querySelector('.doodle__cursor')!;
      expect(cursor.getAttribute('data-kind')).toBe('none');
      // All three faces are drawn; the stylesheet shows the one named.
      // Every face is there, each a drawn strip like the rest; the stylesheet shows the one named.
      expect(CURSOR_FACES).toEqual(['hand', 'grab', 'scissors', 'snip', 'thumb']);
      const faces = [...cursor.querySelectorAll<HTMLElement>(':scope > .cursor')];
      expect(faces.map((f) => f.getAttribute('data-face'))).toEqual([...CURSOR_FACES]);
      expect(faces.map((f) => f.querySelector<HTMLElement>(':scope > .boil')!.style.getPropertyValue('--strip'))).toEqual(CURSOR_FACES.map((f) => `url(/landing_doodles/cursor-${f}.webp)`));
      // The barber is not picked up, and the thought and its circles stay outside the dragged box.
      expect(container.querySelector('.doodle--barber .doodle__drag')).toBeNull();
      expect(drag.querySelector('.doodle__bubble, .doodle__dot')).toBeNull();
    });
    it('the dragged box holds just him and then the cursor: nothing wraps him to stretch him, and there is no put-down marker (he is not pulled into the lane any more)', () => {
      const { container } = render(<MessageThread sent="a" received="b" doodles stage={8} cursor="thumb" />);
      const drag = container.querySelector('.doodle--me > .doodle__drag')!;
      expect([...drag.children].map((el) => el.className)).toEqual(['doodle__item doodle__who', 'doodle__cursor']);
      expect(drag.querySelector(':scope > .doodle__item.doodle__who > .doodle__bounce > .doodle__before')).not.toBeNull();
      expect(drag.querySelector(':scope > .doodle__who .doodle__cursor')).toBeNull(); // the cursor is beside him, not in him
      expect(container.querySelector('.doodle__suck, .doodle__put')).toBeNull();
      // Beside the dragged box there is only his thought and its two circles.
      expect([...container.querySelector('.doodle--me')!.children].map((el) => el.className)).toEqual(['doodle__drag', 'doodle__item doodle__dot doodle__dot--1', 'doodle__item doodle__dot doodle__dot--2', 'doodle__item doodle__bubble']);
    });
    it('shows the cursor it is given and marks the cut', () => {
      for (const kind of ['hand', 'grab', 'scissors', 'thumb'] as const) {
        const { container, unmount } = render(<MessageThread sent="a" received="b" doodles stage={8} cursor={kind} cut={kind === 'scissors'} />);
        expect(container.querySelector('.doodle__cursor')!.getAttribute('data-kind')).toBe(kind);
        expect(container.querySelector('.doodle__drag')!.getAttribute('data-cut')).toBe(String(kind === 'scissors'));
        unmount();
      }
    });
    it('has the drawing of him after the cut laid over the one before, for the stylesheet to swap at the snip', () => {
      expect(CUT_STRIP).toBe('me-cut');
      const { container } = render(<MessageThread sent="a" received="b" doodles stage={8} cut />);
      const bounce = container.querySelector('.doodle__who .doodle__bounce')!;
      expect(bounce.querySelector<HTMLElement>('.doodle__before')!.style.getPropertyValue('--strip')).toBe('url(/landing_doodles/me.webp)');
      expect(bounce.querySelector<HTMLElement>('.doodle__after')!.style.getPropertyValue('--strip')).toBe('url(/landing_doodles/me-cut.webp)');
    });

    it('a piece that was there and is not any more is marked as having left (so it can go, not blink out); one that has not come yet is not', () => {
      const leftOf = (c: HTMLElement) => [...c.querySelectorAll('[data-left]')].map((el) => el.className);
      // Loaded part-way: what has not come yet has no mark.
      const view = render(<MessageThread sent="a" received="b" doodles stage={3} />);
      expect(leftOf(view.container)).toEqual([]);
      // On to the end, then scrolled back to the third beat: everything from the fourth on has left.
      view.rerender(<MessageThread sent="a" received="b" doodles stage={8} />);
      expect(leftOf(view.container)).toEqual([]);
      view.rerender(<MessageThread sent="a" received="b" doodles stage={3} />);
      expect(leftOf(view.container)).toEqual([
        'msg-row msg-row--received',
        'doodle__item doodle__bubble',
        'doodle__item doodle__who', 'doodle__item doodle__dot doodle__dot--1', 'doodle__item doodle__dot doodle__dot--2', 'doodle__item doodle__bubble',
      ]);
      for (const el of view.container.querySelectorAll('[data-left]')) expect(el.getAttribute('data-on')).toBe('false');
      // Back again, the marks go: they come as they first did.
      view.rerender(<MessageThread sent="a" received="b" doodles stage={8} />);
      expect(leftOf(view.container)).toEqual([]);
    });

    it('the cursor is marked as having left only once it has been up and the page is back before it', () => {
      const view = render(<MessageThread sent="a" received="b" doodles stage={8} cursor="none" />);
      const cursor = () => view.container.querySelector('.doodle__cursor')!;
      expect(cursor().hasAttribute('data-left')).toBe(false);
      view.rerender(<MessageThread sent="a" received="b" doodles stage={8} cursor="hand" />);
      expect(cursor().hasAttribute('data-left')).toBe(false);
      view.rerender(<MessageThread sent="a" received="b" doodles stage={8} cursor="none" />);
      expect(cursor().hasAttribute('data-left')).toBe(true);
    });

    it('the blue over his face is a drawing laid over him, in step with him, and is marked to show only when told', () => {
      expect(GLOOM_STRIP).toBe('me-gloom');
      const drag = (gloom: boolean) => render(<MessageThread sent="a" received="b" doodles stage={8} cut gloom={gloom} />).container.querySelector('.doodle--me .doodle__drag') as HTMLElement;
      const off = drag(false);
      expect(off.getAttribute('data-gloom')).toBe('false');
      const blue = off.querySelector('.doodle__bounce > .doodle__gloom') as HTMLElement; // inside what bounces and leans: it goes with him
      expect(blue.className).toBe('boil doodle__gloom');
      expect(blue.style.getPropertyValue('--strip')).toBe('url(/landing_doodles/me-gloom.webp)');
      const cutDrawing = off.querySelector('.doodle__after') as HTMLElement;
      expect(blue.style.getPropertyValue('--boil-delay')).toBe(cutDrawing.style.getPropertyValue('--boil-delay')); // redrawn on the same beat as he is
      expect([...off.querySelector('.doodle__bounce')!.children].map((c) => c.className)).toEqual(['boil doodle__before', 'boil doodle__after', 'boil doodle__gloom']); // over both drawings of him
      cleanup();
      expect(drag(true).getAttribute('data-gloom')).toBe('true');
      cleanup();
      // By default (and for the barber) there is none of it.
      const plain = render(<MessageThread sent="a" received="b" doodles stage={8} />).container;
      expect(plain.querySelector('.doodle--me .doodle__drag')!.getAttribute('data-gloom')).toBe('false');
      expect(plain.querySelectorAll('.doodle--barber .doodle__gloom')).toHaveLength(0);
    });

    it('the barber is pleased once the cut is on the client: his other drawing (eyes shut in a smile) is the one marked to show, in step with the first', () => {
      expect(GLAD_STRIP).toBe('barber-happy');
      const who = (cut: boolean) => render(<MessageThread sent="a" received="b" doodles stage={8} cut={cut} />).container.querySelector('.doodle--barber .doodle__who') as HTMLElement;
      const before = who(false);
      expect(before.getAttribute('data-glad')).toBe('false');
      const drawings = [...before.querySelectorAll<HTMLElement>(':scope > .boil')];
      expect(drawings.map((d) => d.className)).toEqual(['boil doodle__before', 'boil doodle__after']);
      expect(drawings.map((d) => d.style.getPropertyValue('--strip'))).toEqual(['url(/landing_doodles/barber.webp)', 'url(/landing_doodles/barber-happy.webp)']);
      // Both redraw on the same beat: swapped mid-way, his outline does not jump to another frame.
      expect(drawings[1].style.getPropertyValue('--boil-delay')).toBe(drawings[0].style.getPropertyValue('--boil-delay'));
      cleanup();
      expect(who(true).getAttribute('data-glad')).toBe('true');
    });
    it('marks his two circles as gone when told (his thought is carried, not gone), and never the barber\'s', () => {
      const still = render(<MessageThread sent="a" received="b" doodles stage={8} />);
      expect([...still.container.querySelectorAll('.doodle--me [data-gone]')].map((el) => el.getAttribute('data-gone'))).toEqual(['false', 'false']);
      expect(still.container.querySelector('.doodle--me .doodle__bubble')!.getAttribute('data-carried')).toBe('false');
      still.unmount();
      const { container } = render(<MessageThread sent="a" received="b" doodles stage={8} thoughtGone />);
      const gone = [...container.querySelectorAll('.doodle--me [data-gone="true"]')];
      expect(gone.map((el) => el.className)).toEqual(['doodle__item doodle__dot doodle__dot--1', 'doodle__item doodle__dot doodle__dot--2']);
      const bubble = container.querySelector('.doodle--me .doodle__bubble')!;
      expect(bubble.getAttribute('data-carried')).toBe('true'); // his thought goes along with him
      expect(bubble.hasAttribute('data-gone')).toBe(false);
      expect(container.querySelector('.doodle--me .doodle__who')!.hasAttribute('data-gone')).toBe(false); // he stays
      expect(container.querySelectorAll('.doodle--barber [data-gone], .doodle--barber [data-carried]')).toHaveLength(0);
    });
    it('gives his thought one shine layer, lit only when told to shine (the thumbs-up alone does not light it), and the barber\'s thought none', () => {
      const { container } = render(<MessageThread sent="a" received="b" doodles stage={8} />);
      expect(container.querySelectorAll('.doodle--me .doodle__bubble > .doodle__shine')).toHaveLength(1);
      expect(container.querySelectorAll('.doodle--barber .doodle__shine')).toHaveLength(0);
      expect(container.querySelectorAll('.doodle--barber .doodle__bubble[data-shine], .doodle--barber .doodle__bubble[data-carried]')).toHaveLength(0);
      cleanup();
      const shine = (props: { shine?: boolean; cursor?: 'none' | 'hand' | 'grab' | 'scissors' | 'thumb' }) => {
        const r = render(<MessageThread sent="a" received="b" doodles stage={8} {...props} />);
        const v = r.container.querySelector('.doodle--me .doodle__bubble')!.getAttribute('data-shine');
        r.unmount();
        return v;
      };
      expect(shine({})).toBe('false');
      for (const kind of ['none', 'hand', 'grab', 'scissors', 'thumb'] as const) {
        expect(shine({ cursor: kind }), `cursor ${kind} alone`).toBe('false');
        expect(shine({ cursor: kind, shine: true }), `cursor ${kind} with shine`).toBe('true');
      }
    });

    it('without doodles there is nothing to pick up', () => {
      const { container } = render(<MessageThread sent="a" received="b" stage={8} cursor="hand" cut />);
      expect(container.querySelector('.doodle__drag, .doodle__cursor')).toBeNull();
    });
  });

  describe('with doodles', () => {
    const on = (el: Element | null) => el?.getAttribute('data-on');
    const stageOf = (c: HTMLElement) => c.querySelector('.msg-thread')!.getAttribute('data-stage');
    /** Every piece of the story, by the beat that brings it. */
    const pieces = (c: HTMLElement) => ({
      1: [c.querySelector('.msg-row--sent'), c.querySelector('.doodle--me .doodle__who')],
      2: [c.querySelector('.doodle--me .doodle__dot--1')],
      3: [c.querySelector('.doodle--me .doodle__dot--2')],
      4: [c.querySelector('.doodle--me .doodle__bubble')],
      5: [c.querySelector('.msg-row--received'), c.querySelector('.doodle--barber .doodle__who')],
      6: [c.querySelector('.doodle--barber .doodle__dot--1')],
      7: [c.querySelector('.doodle--barber .doodle__dot--2')],
      8: [c.querySelector('.doodle--barber .doodle__bubble')],
    } as Record<number, Element[]>);

    it('has the story markup: classes, strips, hidden from readers, both of them with two circles and a thought', () => {
      const { container } = render(<MessageThread sent={SENT} received={RECEIVED} doodles stage={8} />);
      const root = container.querySelector('.msg-thread')!;
      expect(root.classList.contains('msg-thread--doodles')).toBe(true);
      expect(root.classList.contains('msg-thread--staged')).toBe(true);
      expect(root.hasAttribute('data-state')).toBe(false);
      const me = container.querySelector('.doodle.doodle--me')!;
      const barber = container.querySelector('.doodle.doodle--barber')!;
      for (const el of [me, barber]) {
        expect(el.getAttribute('aria-hidden')).toBe('true');
        expect(el.querySelectorAll('.doodle__who')).toHaveLength(1);
        expect(el.querySelectorAll('.doodle__dot')).toHaveLength(2);
        expect(el.querySelectorAll('.doodle__dot--1')).toHaveLength(1);
        expect(el.querySelectorAll('.doodle__dot--2')).toHaveLength(1);
        expect(el.querySelectorAll('.doodle__bubble')).toHaveLength(1);
      }
      const strips = (el: Element) => [...el.querySelectorAll<HTMLElement>('.boil')].map((b) => b.style.getPropertyValue('--strip'));
      expect(strips(me)).toEqual(['me', 'me-cut', 'me-gloom', 'cursor-hand', 'cursor-grab', 'cursor-scissors', 'cursor-snip', 'cursor-thumb', 'dot', 'dot', 'bubble-want'].map((n) => `url(/landing_doodles/${n}.webp)`)); // him, him after the cut, the cursor's faces, his thought
      expect(strips(barber)).toEqual(['barber', 'barber-happy', 'dot', 'dot', 'bubble-heard'].map((n) => `url(/landing_doodles/${n}.webp)`));
      expect(container.querySelector('.msg--sent')!.textContent).toBe(SENT);
      expect(container.querySelector('.msg--received')!.textContent).toBe(RECEIVED);
    });

    it('without a stage (doodles on) it shows the whole story: stage 8, everything on', () => {
      const { container } = render(<MessageThread sent={SENT} received={RECEIVED} doodles />);
      expect(stageOf(container)).toBe('8');
      const marked = container.querySelectorAll('[data-on]');
      expect(marked).toHaveLength(10); // 2 rows + 4 pieces per drawing
      for (const el of marked) expect(on(el)).toBe('true');
    });

    it('stage 0 shows nothing', () => {
      const { container } = render(<MessageThread sent={SENT} received={RECEIVED} doodles stage={0} />);
      expect(stageOf(container)).toBe('0');
      for (const el of container.querySelectorAll('[data-on]')) expect(on(el)).toBe('false');
    });

    it('each piece is on from its own beat and not before, stage by stage', () => {
      for (let stage = 0; stage <= 8; stage++) {
        const { container } = render(<MessageThread sent={SENT} received={RECEIVED} doodles stage={stage} />);
        expect(stageOf(container)).toBe(String(stage));
        for (const [beat, els] of Object.entries(pieces(container))) {
          for (const el of els) expect(on(el), `stage ${stage}, beat ${beat}`).toBe(String(stage >= Number(beat)));
        }
        cleanup();
      }
    });

    it('the barber\'s two circles arrive on their own beats, between his arrival and his thought', () => {
      const { container, rerender } = render(<MessageThread sent={SENT} received={RECEIVED} doodles stage={5} />);
      const dot1 = container.querySelector('.doodle--barber .doodle__dot--1'), dot2 = container.querySelector('.doodle--barber .doodle__dot--2'), heard = container.querySelector('.doodle--barber .doodle__bubble');
      expect([on(dot1), on(dot2), on(heard)]).toEqual(['false', 'false', 'false']);
      rerender(<MessageThread sent={SENT} received={RECEIVED} doodles stage={6} />);
      expect([on(dot1), on(dot2), on(heard)]).toEqual(['true', 'false', 'false']);
      rerender(<MessageThread sent={SENT} received={RECEIVED} doodles stage={7} />);
      expect([on(dot1), on(dot2), on(heard)]).toEqual(['true', 'true', 'false']);
      rerender(<MessageThread sent={SENT} received={RECEIVED} doodles stage={8} />);
      expect([on(dot1), on(dot2), on(heard)]).toEqual(['true', 'true', 'true']);
    });

    it('follows the stage it is given, forwards and back', () => {
      const { container, rerender } = render(<MessageThread sent={SENT} received={RECEIVED} doodles stage={0} />);
      const seen: string[] = [];
      for (const s of [1, 2, 3, 4, 5, 6, 7, 8, 5, 1, 0]) {
        rerender(<MessageThread sent={SENT} received={RECEIVED} doodles stage={s} />);
        seen.push(stageOf(container)!);
      }
      expect(seen).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '5', '1', '0']);
      expect(on(container.querySelector('.msg-row--sent'))).toBe('false');
    });

    it('a stage without doodles is the staged two-bubble thread: rows only, no drawings', () => {
      const { container } = render(<MessageThread sent={SENT} received={RECEIVED} stage={5} />);
      const root = container.querySelector('.msg-thread')!;
      expect(root.className).toBe('msg-thread msg-thread--staged');
      expect(container.querySelector('.doodle')).toBeNull();
      expect(on(container.querySelector('.msg-row--sent'))).toBe('true');
      expect(on(container.querySelector('.msg-row--received'))).toBe('true');
    });

    it('does not listen to the scroll itself (the story above it does)', () => {
      const add = vi.spyOn(window, 'addEventListener');
      render(<MessageThread sent={SENT} received={RECEIVED} doodles stage={3} />);
      expect(add.mock.calls.filter(([type]) => type === 'scroll')).toHaveLength(0);
      add.mockRestore();
    });
  });
  it('the cursor is at the client\'s side while the story plays, and at the barber\'s once it is over (thumbBy): the same cursor, once, and nothing else moved', () => {
    const playing = render(<MessageThread sent="a" received="b" doodles stage={8} cursor="thumb" cut />);
    expect(playing.container.querySelectorAll('.doodle__cursor')).toHaveLength(1);
    expect(playing.container.querySelector('.doodle--me .doodle__drag > .doodle__cursor')!.getAttribute('data-kind')).toBe('thumb');
    expect(playing.container.querySelector('.doodle--barber .doodle__cursor')).toBeNull();
    const others = (c: HTMLElement) => [...c.querySelectorAll('.doodle > *, .doodle__drag > *')].filter((el) => !el.classList.contains('doodle__cursor')).map((el) => el.className);
    const before = others(playing.container as HTMLElement);
    playing.unmount();
    const over = render(<MessageThread sent="a" received="b" doodles stage={8} cursor="thumb" cut thumbBy="barber" />);
    expect(over.container.querySelectorAll('.doodle__cursor')).toHaveLength(1);
    const thumb = over.container.querySelector('.doodle--barber > .doodle__cursor')!;
    expect(thumb.getAttribute('data-kind')).toBe('thumb');
    expect(thumb.hasAttribute('data-left')).toBe(false);
    expect(thumb.querySelectorAll('.cursor .boil')).toHaveLength(5); // every face, as at his side
    expect(over.container.querySelector('.doodle--me .doodle__cursor')).toBeNull();
    expect(others(over.container as HTMLElement)).toEqual(before);
  });
});
