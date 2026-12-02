// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CROSS_STEPS, SETTLE_STEP } from '@/lib/landing/doodleStory';

import {
  GROUNDS, HEADLINES, STORIES, HEAD_FONTS, HERO_LAB_DEFAULT, HERO_LAB_FONTS_CSS, DEMO_MOTIONS, DEMO_STYLES, HOW_IT_WORKS, SUBTITLES, SUB_FONTS, heroLabView, useHeroLabChoice, type HeroLabChoice,
  LANE_LINES, RULE_LINES, SIGNUP_FONTS, SIGN_ENTERS, SIGN_FONTS, SIGN_FONTS_CSS, STAT_TEXTS, HeroLabSwitch, signFontVars,
} from './HeroLab';

let latest: HeroLabChoice;
function Harness({ on = true }: { on?: boolean }) {
  latest = useHeroLabChoice(on);
  return null;
}

beforeEach(() => {
  // A fresh in-memory store per test (Node's own global localStorage is undefined here and shadows jsdom's).
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => store.clear(),
  });
});
afterEach(() => { cleanup(); document.querySelector('link[data-hero-lab]')?.remove(); vi.unstubAllGlobals(); });

const LISTS = { headline: HEADLINES, headFont: HEAD_FONTS, sub: SUBTITLES, subFont: SUB_FONTS };

describe('the option lists', () => {
  it('start with what the page ships, have unique ids, and offer real variety', () => {
    for (const [name, list] of Object.entries(LISTS)) {
      expect(list[0].label, name).toMatch(/current/);
      expect(new Set(list.map((o) => o.id)).size, name).toBe(list.length);
      expect(list.length, name).toBeGreaterThanOrEqual(7);
    }
    expect(HEADLINES[0].lines).toEqual(['test-drive', 'your next cut.']);
    expect(SUBTITLES[0].lines).toEqual(['endless imagination for who “you” could be.']);
    expect(HEAD_FONTS[0].family).toContain('--font-geist');
    expect(SUB_FONTS[0].family).toContain('--font-montserrat');
  });

  it('offers the scroll rack (shipped) or the old step cards', () => {
    expect(HOW_IT_WORKS.map((o) => o.id)).toEqual(['reel', 'cards']);
    expect(HOW_IT_WORKS[0].label).toBe('Scroll rack (current)');
    expect(HERO_LAB_DEFAULT.how).toBe('reel');
  });

  it('keeps the copy in the page\'s voice: lowercase two-line headlines, no risk-free promises', () => {
    for (const s of SUBTITLES) expect([1, 2]).toContain(s.lines.length);
    for (const h of HEADLINES) {
      expect(h.lines.length).toBe(2);
      expect(h.lines.join(' ').replace(/3D/g, '')).toBe(h.lines.join(' ').replace(/3D/g, '').toLowerCase());
    }
    for (const c of [...HEADLINES, ...SUBTITLES]) expect(c.lines.join(' ')).not.toMatch(/no risk|risk-free|guarantee/i);
  });

  it('asks Google Fonts for every outside family exactly once', () => {
    const families = [...HERO_LAB_FONTS_CSS.matchAll(/family=([^:&]+)/g)].map((m) => m[1].replace(/\+/g, ' '));
    expect(new Set(families).size).toBe(families.length);
    for (const f of [...SUB_FONTS, ...HEAD_FONTS]) {
      const name = f.family.match(/^"([^"]+)"/)?.[1];
      if (name) expect(families, f.label).toContain(name);
    }
  });
});

describe('heroLabView', () => {
  it('is all null (or the shipped sky and doodles) for the default, so the shipped page renders exactly as before', () => {
    expect(heroLabView(HERO_LAB_DEFAULT)).toEqual({ headline: null, headFont: null, sub: null, subFont: null, stepCards: false, demo: undefined, ground: 'sky', doodles: true });
  });

  it('gives the page the picked words and fonts', () => {
    const view = heroLabView({ headline: 'see-the-cut', headFont: 'instrument-serif', sub: 'stop-describing', subFont: 'geist', how: 'cards' });
    expect(view.stepCards).toBe(true);
    expect(view.headline).toEqual(['see the cut', 'before the cut.']);
    expect(view.sub).toEqual(['Stop describing haircuts. Start showing them.', 'One selfie is all it takes.']);
    expect(view.headFont!.style.fontFamily).toContain('Instrument Serif');
    expect(view.headFont!.scale).toBeGreaterThan(1);
    expect(view.subFont!.style).toMatchObject({ fontStyle: 'normal', fontWeight: 400, fontVariationSettings: 'normal' });
    expect(view.subFont!.scale).toBe(1);
  });

  it('offers five motions for the demo, press first and shipped, and reports it as nothing to change', () => {
    expect(DEMO_MOTIONS.map((o) => o.id)).toEqual(['press', 'scroll-steady', 'whip', 'sway', 'turntable']);
    expect(DEMO_MOTIONS[0].label).toMatch(/current/);
    expect(DEMO_MOTIONS.slice(1).every((o) => !/current/.test(o.label))).toBe(true);
    expect(HERO_LAB_DEFAULT.motion).toBe('press');
    expect(heroLabView(HERO_LAB_DEFAULT).motion).toBeUndefined();
    expect(heroLabView({ ...HERO_LAB_DEFAULT, motion: 'press' }).motion).toBeUndefined();
    expect(heroLabView({ ...HERO_LAB_DEFAULT, motion: 'gone' }).motion).toBeUndefined();
  });

  it('maps the scroll options to the script\'s names: scroll-steady to steady, whip to spin, sway and turntable as they are', () => {
    expect(heroLabView({ ...HERO_LAB_DEFAULT, motion: 'scroll-steady' }).motion).toBe('steady');
    expect(heroLabView({ ...HERO_LAB_DEFAULT, motion: 'whip' }).motion).toBe('spin');
    expect(heroLabView({ ...HERO_LAB_DEFAULT, motion: 'sway' }).motion).toBe('sway');
    expect(heroLabView({ ...HERO_LAB_DEFAULT, motion: 'turntable' }).motion).toBe('turntable');
  });

  it('sends a remembered \'steady\' or \'spin\' (ids from when they were the page\'s own) back to press', () => {
    for (const old of ['steady', 'spin']) {
      expect(heroLabView({ ...HERO_LAB_DEFAULT, motion: old }).motion).toBeUndefined();
    }
    window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ motion: 'spin' }));
    render(<Harness />);
    expect(latest.motion).toBe('press');
    cleanup();
    window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ motion: 'steady' }));
    render(<Harness />);
    expect(latest.motion).toBe('press');
  });

  it('passes the picked demo style on, and leaves it undefined for the shipped one', () => {
    expect(DEMO_STYLES.map((o) => o.id)).toEqual(['studio', 'sticker', 'gallery', 'night']);
    expect(DEMO_STYLES[0].label).toMatch(/current/);
    expect(HERO_LAB_DEFAULT.demo).toBe('studio');
    expect(heroLabView({ ...HERO_LAB_DEFAULT, demo: 'studio' }).demo).toBeUndefined();
    expect(heroLabView({ ...HERO_LAB_DEFAULT, demo: 'sticker' }).demo).toBe('sticker');
    expect(heroLabView({ ...HERO_LAB_DEFAULT, demo: 'night' }).demo).toBe('night');
    expect(heroLabView({ ...HERO_LAB_DEFAULT, demo: 'gone' }).demo).toBeUndefined();
  });

  it('offers grounds for the problem section (sky shipped, paper first in the list)', () => {
    expect(GROUNDS.map((o) => o.id)).toEqual(['paper', 'sky', 'tapestry']);
    expect(GROUNDS[0].label).toBe('Paper: no picture');
    expect(GROUNDS.find((g) => g.id === 'sky')!.label).toBe('Sky: clouds across the whole section (current)');
    expect(HERO_LAB_DEFAULT.ground).toBe('sky');
    // the ground is always a valid id: the section is dressed whatever was remembered
    expect(heroLabView(HERO_LAB_DEFAULT).ground).toBe('sky');
    expect(heroLabView({ ...HERO_LAB_DEFAULT, ground: 'paper' }).ground).toBe('paper');
    expect(heroLabView({ ...HERO_LAB_DEFAULT, ground: 'tapestry' }).ground).toBe('tapestry');
    expect(heroLabView({ ...HERO_LAB_DEFAULT, ground: 'denim' }).ground).toBe('sky'); // a removed ground falls back to the shipped one
    expect(heroLabView({ ...HERO_LAB_DEFAULT, ground: 'gone' }).ground).toBe('sky');
  });

  it('offers the problem story as doodles (shipped) or plain', () => {
    expect(STORIES.map((o) => o.id)).toEqual(['doodles', 'plain']);
    expect(STORIES[0].label).toMatch(/current/);
    expect(HERO_LAB_DEFAULT.story).toBe('doodles');
    expect(heroLabView(HERO_LAB_DEFAULT).doodles).toBe(true);
    expect(heroLabView({ ...HERO_LAB_DEFAULT, story: 'plain' }).doodles).toBe(false);
    expect(heroLabView({ ...HERO_LAB_DEFAULT, story: 'gone' }).doodles).toBe(true);
  });

  it('offers faces for the signs\' lettering, each fitted to a sign: the first shipped, the rest handed to the page as the stylesheet\'s properties', () => {
    expect(SIGN_FONTS.map((f) => f.id)).toEqual(['overpass', 'montserrat', 'barlow', 'archivo', 'anton', 'bebas', 'oswald']);
    expect(SIGN_FONTS[0].label).toMatch(/current/);
    expect(SIGN_FONTS[0].family).toMatch(/^var\(--font-overpass\)/); // the page's own copy of it
    expect(SIGN_FONTS[1]).toMatchObject({ scale: 1, caption: 1, stretch: 1, track: 0, tall: 1 }); // (the sizes in the stylesheet are Montserrat's; every fit is beside it)
    expect(HERO_LAB_DEFAULT.signFont).toBe('overpass');
    // With nothing picked the stylesheet gives the problem section the shipped face's fit itself.
    const sheet = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
    const shipped = sheet.match(/\n\.problem \{ (--sign-font:[^}]*) \}/)![1];
    for (const [name, value] of Object.entries(signFontVars(SIGN_FONTS[0]))) expect(shipped, name).toContain(`${name}: ${value};`);
    expect(readFileSync(join(process.cwd(), 'src/app/layout.tsx'), 'utf8')).toMatch(/Overpass\(\{ subsets: \['latin'\], weight: \['800', '900'\], variable: '--font-overpass'/);
    expect(heroLabView(HERO_LAB_DEFAULT).signFont).toBeUndefined();
    expect(heroLabView({ ...HERO_LAB_DEFAULT, signFont: 'gone' }).signFont).toBeUndefined();
    const anton = SIGN_FONTS.find((f) => f.id === 'anton')!;
    expect(heroLabView({ ...HERO_LAB_DEFAULT, signFont: 'anton' }).signFont).toEqual(signFontVars(anton));
    expect(signFontVars(anton)).toEqual({ '--sign-font': '"Anton", system-ui, sans-serif', '--sign-weight': '400', '--sign-heavy': '400', '--sign-scale': String(anton.scale), '--sign-cap': String(anton.caption), '--sign-stretch': String(anton.stretch), '--sign-track': `${anton.track}em`, '--sign-tall': String(anton.tall) });
    for (const font of SIGN_FONTS) {
      // Fitted within reason: nothing set at half or double its size, or pulled out of shape.
      expect(font.scale, font.id).toBeGreaterThan(0.7); expect(font.scale, font.id).toBeLessThan(1.6);
      expect(font.stretch, font.id).toBeGreaterThanOrEqual(1); expect(font.stretch, font.id).toBeLessThanOrEqual(1.15);
      expect(Math.abs(font.track), font.id).toBeLessThanOrEqual(0.04);
      expect(font.heavy, font.id).toBeGreaterThanOrEqual(font.weight);
    }
    // Every face but the page's own is brought in by the stylesheet the page links beside the switches, at the weights it is set in.
    for (const font of SIGN_FONTS.filter((f) => !f.family.startsWith('var('))) {
      const name = font.family.match(/^"([^"]+)"/)![1];
      const spec = SIGN_FONTS_CSS.match(new RegExp(`family=${name.replace(/ /g, '\\+')}(:wght@([\\d;]+))?(&|$)`));
      expect(spec, name).not.toBeNull();
      if (spec![2]) for (const weight of [font.weight, font.heavy]) expect(spec![2].split(';'), name).toContain(String(weight));
    }
  });

  it('offers ways for the first sign to come in, the cut shipped; the stylesheet has a rule for each of the others', () => {
    expect(SIGN_ENTERS.map((o) => o.id)).toEqual(['mist-long', 'mist', 'cut', 'soft', 'fog']);
    expect(SIGN_ENTERS[0].label).toMatch(/current/);
    expect(HERO_LAB_DEFAULT.signEnter).toBe('mist-long');
    expect(heroLabView(HERO_LAB_DEFAULT).signEnter).toBeUndefined(); // (the page puts the long mist on when nothing is picked)
    expect(readFileSync(join(process.cwd(), 'src/components/landing/LandingPage.tsx'), 'utf8')).toContain("data-sign-enter={lab.signEnter ?? 'mist-long'}");
    expect(heroLabView({ ...HERO_LAB_DEFAULT, signEnter: 'cut' }).signEnter).toBe('cut');
    expect(heroLabView({ ...HERO_LAB_DEFAULT, signEnter: 'mist' }).signEnter).toBe('mist');
    expect(heroLabView({ ...HERO_LAB_DEFAULT, signEnter: 'gone' }).signEnter).toBeUndefined();
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
    for (const { id } of SIGN_ENTERS.filter((o) => o.id !== 'cut')) expect(css, id).toMatch(new RegExp(`\\.problem\\[data-sign-enter(\\^)?="${id.split('-')[0]}"\\] \\.statlane__fact\\[data-fresh="true"\\]`));
    // The shipped one: drawn out a tenth and laid a fifth of its width ahead of the client, so the sign is whole close behind him.
    expect(css).toContain('.problem[data-sign-enter="mist-long"] .statlane__fact[data-fresh="true"] { --mist-long: 1.1; --mist-lead: calc(var(--mist-w) * 0.2); --to-x: calc(var(--lead-x) + var(--mist-lead)); }');
    // How soon that is, on a 1280 window with the plate (430 wide, centred): the picture is all there 220px (feather and cloud) from its right
    // edge, so behind his middle by 220 * 1.1 - 120. The sign is whole when that place has passed its right edge.
    const span = 1280 + 172.8, behind = (150 + 70) * 1.1 - 600 * 0.2, whole = (1280 / 2 + 430 / 2 + behind + 172.8 / 2) / span;
    expect(whole * CROSS_STEPS + 1).toBeLessThan(SETTLE_STEP + 2); // about when the lane takes over
    expect((640 + 215 + (150 + 70) * 1.8 + 86.4) / span * CROSS_STEPS + 1).toBeGreaterThan(SETTLE_STEP + 15); // (as it first was: a second later)
  });

  it('offers three signs and four ways on the sky to set the figure\'s words, the first shipped', () => {
    expect(STAT_TEXTS.map((o) => o.id)).toEqual(['plate', 'stack', 'poster', 'road', 'sentence', 'card', 'hand']);
    expect(STAT_TEXTS[0].label).toMatch(/current/);
    expect(STAT_TEXTS.slice(1).every((o) => !/current/.test(o.label))).toBe(true);
    expect(HERO_LAB_DEFAULT.statText).toBe('plate');
    expect(heroLabView(HERO_LAB_DEFAULT).statText).toBeUndefined();
    expect(heroLabView({ ...HERO_LAB_DEFAULT, statText: 'card' }).statText).toBe('card');
    expect(heroLabView({ ...HERO_LAB_DEFAULT, statText: 'gone' }).statText).toBeUndefined();
  });

  it('offers lines for under the thread, none shipped, with the tapered pen line, a plain ruled one and two brush strokes', () => {
    expect(RULE_LINES.map((o) => o.id)).toEqual(['none', 'thin', 'plain', 'dry', 'ink']);
    expect(RULE_LINES[0].label).toMatch(/current/);
    expect(RULE_LINES.slice(1).every((o) => !/current/.test(o.label))).toBe(true);
    expect(HERO_LAB_DEFAULT.rule).toBe('none');
    expect(heroLabView(HERO_LAB_DEFAULT).rule).toBeUndefined();
    for (const id of ['thin', 'plain', 'dry', 'ink']) expect(heroLabView({ ...HERO_LAB_DEFAULT, rule: id }).rule).toBe(id);
    expect(heroLabView({ ...HERO_LAB_DEFAULT, rule: 'gone' }).rule).toBeUndefined();
    const said = vi.spyOn(console, 'info').mockImplementation(() => {});
    window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ rule: 'ink' }));
    render(<Harness />);
    expect(latest).toEqual({ ...HERO_LAB_DEFAULT, rule: 'ink' });
    said.mockRestore();
  });

  it('offers three ground lines for the lane: the drawn stroke shipped, and the pen line in white or black', () => {
    expect(LANE_LINES.map((o) => o.id)).toEqual(['drawn', 'thin', 'thin-black']);
    expect(LANE_LINES[0].label).toMatch(/current/);
    expect(LANE_LINES.slice(1).every((o) => !/current/.test(o.label))).toBe(true);
    expect(HERO_LAB_DEFAULT.laneLine).toBe('drawn');
    expect(heroLabView(HERO_LAB_DEFAULT).laneLine).toBeUndefined();
    for (const id of ['thin', 'thin-black']) expect(heroLabView({ ...HERO_LAB_DEFAULT, laneLine: id }).laneLine).toBe(id);
    // (A pick remembered from an option that is no longer offered is passed over.)
    expect(heroLabView({ ...HERO_LAB_DEFAULT, laneLine: 'dry' }).laneLine).toBeUndefined();
    window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ laneLine: 'dry' }));
    render(<Harness />);
    expect(latest).toEqual(HERO_LAB_DEFAULT);
  });

  it('a switch on the page picks one of a row\'s options: it marks the pick, remembers it with the others, and the page follows at once', () => {
    const said = vi.spyOn(console, 'info').mockImplementation(() => {});
    window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ statText: 'card' }));
    const { container } = render(<><Harness /><HeroLabSwitch row="laneLine" label="Ground line" /></>);
    // It is put straight into <body>, not where the page renders it (the sections there would lie over it).
    expect(container.querySelector('.lab-switch')).toBeNull();
    const group = document.body.querySelector(':scope > .lab-switch')!;
    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-label')).toBe('Ground line');
    const options = [...group.querySelectorAll<HTMLButtonElement>('button.lab-switch__option')];
    expect(options.map((b) => b.textContent)).toEqual(['Drawn', 'Thin white', 'Thin black']);
    expect(options.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    act(() => { options[2].click(); });
    expect(options.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
    expect(JSON.parse(window.localStorage.getItem('shapeup.heroLab.v3')!)).toEqual({ statText: 'card', laneLine: 'thin-black' });
    expect(latest).toEqual({ ...HERO_LAB_DEFAULT, statText: 'card', laneLine: 'thin-black' });
    // Back to the shipped option, with nothing else picked: the page is as shipped again.
    window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ laneLine: 'thin-black' }));
    act(() => { options[0].click(); });
    expect(latest).toEqual(HERO_LAB_DEFAULT);
    said.mockRestore();
  });

  it('a switch remembers what was picked before the page was loaded', () => {
    window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ laneLine: 'thin' }));
    render(<HeroLabSwitch row="laneLine" label="Ground line" />);
    expect([...document.body.querySelectorAll('.lab-switch__option')].map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
  });

  it('no longer offers ways for the lane\'s lines to come in (the ground line is simply there): a `lines` pick remembered from when there were is passed over', () => {
    expect('lines' in HERO_LAB_DEFAULT).toBe(false);
    expect('lines' in heroLabView(HERO_LAB_DEFAULT)).toBe(false);
    expect('lines' in heroLabView({ ...HERO_LAB_DEFAULT, lines: 'rise' } as HeroLabChoice)).toBe(false);
    window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ lines: 'rise' }));
    render(<Harness />);
    expect(latest).toEqual(HERO_LAB_DEFAULT);
    cleanup();
    const said = vi.spyOn(console, 'info').mockImplementation(() => {});
    window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ lines: 'rise', statText: 'card' }));
    render(<Harness />);
    expect(latest).toEqual({ ...HERO_LAB_DEFAULT, statText: 'card' });
    expect(said.mock.calls[0][0]).not.toContain('lines='); // and it is not named among the picks in force
    said.mockRestore();
  });

  it('offers fonts for the hero\'s sign-up card, Hanken Grotesk shipped, every one of them at 400 (the card is not bold) and loaded', () => {
    expect(SIGNUP_FONTS[0]).toMatchObject({ id: 'hanken', weight: 400, family: 'var(--font-hanken), system-ui, sans-serif' });
    expect(SIGNUP_FONTS[0].label).toMatch(/current/);
    expect(SIGNUP_FONTS.length).toBeGreaterThanOrEqual(6);
    expect(new Set(SIGNUP_FONTS.map((f) => f.id)).size).toBe(SIGNUP_FONTS.length);
    expect(SIGNUP_FONTS.map((f) => f.id)).toEqual(expect.arrayContaining(['dm-sans', 'geist', 'system', 'inter', 'montserrat']));
    for (const f of SIGNUP_FONTS) expect(f.weight, f.id).toBe(400);
    // The faces that are not the app's own are on the lab's font sheet, at 400.
    for (const name of ['Inter', 'Hanken Grotesk', 'Instrument Sans', 'Onest']) expect(HERO_LAB_FONTS_CSS).toMatch(new RegExp(`family=${name.replace(/ /g, '\\+')}:wght@[^&]*400`));
    // The shipped card is Hanken Grotesk, the card's own face: nothing to change. A pick is its font-family.
    expect(HERO_LAB_DEFAULT.signupFont).toBe('hanken');
    expect(heroLabView({ ...HERO_LAB_DEFAULT, signupFont: 'dm-sans' }).signupFont).toContain('--font-dmsans-real');
    expect(heroLabView(HERO_LAB_DEFAULT).signupFont).toBeUndefined();
    expect(heroLabView({ ...HERO_LAB_DEFAULT, signupFont: 'geist' }).signupFont).toContain('--font-geist');
    expect(heroLabView({ ...HERO_LAB_DEFAULT, signupFont: 'gone' }).signupFont).toBeUndefined();
  });

  it('ships IBM Plex Mono for the "Press send" cue (chosen 2026-12-02), with no row left for picking its face', () => {
    expect(Object.keys(HERO_LAB_DEFAULT)).not.toContain('cueFont');
    expect(heroLabView(HERO_LAB_DEFAULT)).not.toHaveProperty('cueFont');
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
    expect(css).not.toContain('.reel-cue-font');
    expect(css).toMatch(/\.reel-cue \{[^}]*font-family: var\(--font-plex-mono\), "IBM Plex Mono", ui-monospace, monospace;[^}]*letter-spacing: 0\.12em;/);
    // Loaded by next/font in the root layout (not from the lab's Google sheet).
    const layout = readFileSync(join(process.cwd(), 'src/app/layout.tsx'), 'utf8');
    expect(layout).toMatch(/IBM_Plex_Mono\(\{[^}]*variable: '--font-plex-mono'/);
    expect(layout).toContain('${plexMono.variable}');
    expect(HERO_LAB_FONTS_CSS).not.toContain('IBM+Plex+Mono');
  });

  it('a second switch sits under the first (slot), not on top of it', () => {
    render(<><HeroLabSwitch row="laneLine" label="Ground line" /><HeroLabSwitch row="signupFont" label="Sign-up font" slot={1} /></>);
    const [first, second] = [...document.body.querySelectorAll<HTMLElement>(':scope > .lab-switch')];
    expect(first.style.top).toBe('');
    expect(second.style.top).toBe('52px');
    expect(second.querySelectorAll('.lab-switch__option')).toHaveLength(SIGNUP_FONTS.length);
  });

  it('shows the reel unless the old cards are picked', () => {
    expect(heroLabView({ ...HERO_LAB_DEFAULT, how: 'reel' }).stepCards).toBe(false);
  });

  it('falls back to the shipped look for an id it does not know', () => {
    expect(heroLabView({ headline: 'gone', headFont: 'gone', sub: 'gone', subFont: 'gone', how: 'gone', demo: 'gone' })).toEqual(heroLabView(HERO_LAB_DEFAULT));
  });
});

describe('useHeroLabChoice', () => {
  it('is the page as shipped when nothing is stored, and loads no outside fonts', () => {
    render(<Harness />);
    expect(latest).toEqual(HERO_LAB_DEFAULT);
    expect(document.querySelectorAll('link[data-hero-lab]').length).toBe(0);
  });

  it('takes the stored picks, ignoring any that are no longer offered, and says so in the console', () => {
    const said = vi.spyOn(console, 'info').mockImplementation(() => {});
    window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ headline: 'in-3d', subFont: 'comic-neue', sub: 'free' }));
    render(<Harness />);
    expect(latest).toEqual({ ...HERO_LAB_DEFAULT, headline: 'in-3d', sub: 'free' });
    expect(document.querySelectorAll('link[data-hero-lab]').length).toBe(1);
    expect(said).toHaveBeenCalledTimes(1);
    expect(said.mock.calls[0][0]).toContain('headline=in-3d, sub=free');
    said.mockRestore();
  });

  it('ignores the store when it is off (the page turns it on only in development)', () => {
    window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ how: 'cards' }));
    render(<Harness on={false} />);
    expect(latest).toEqual(HERO_LAB_DEFAULT);
  });

  it('survives a damaged stored entry', () => {
    window.localStorage.setItem('shapeup.heroLab.v3', '{not json');
    render(<Harness />);
    expect(latest).toEqual(HERO_LAB_DEFAULT);
  });

  it('has no panel on the page: the page renders from the choice, stored picks only in development', () => {
    const page = readFileSync(join(process.cwd(), 'src/components/landing/LandingPage.tsx'), 'utf8');
    expect(page).toMatch(/const lab = heroLabView\(useHeroLabChoice\(process\.env\.NODE_ENV === 'development'\)\);/);
    expect(page).not.toMatch(/<HeroLab\b/);
    expect(readFileSync(join(process.cwd(), 'src/components/landing/HeroLab.tsx'), 'utf8')).not.toMatch(/export default/);
    expect(page).toMatch(/lab\.headline \? lab\.headline\[0\] : t\('test-drive'\)/);
    // The shipped line under the headline: “you” set apart (navy, heavy), in curly quotes. Its colour is the stylesheet's: the lab's colour row is gone now that navy is picked.
    expect(page).toMatch(/\{t\('endless imagination for who'\)\}\{' '\}<em className="landing-sub__you">&ldquo;\{t\('you'\)\}&rdquo;<\/em>\{' '\}\{t\('could be\.'\)\}/);
    expect(page).not.toMatch(/youColour/);
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
    expect(css).not.toMatch(/\.hero-lab/);
    expect(css).toMatch(/\.landing-sub__you \{[^}]*font-weight: 800;[^}]*color: #1f3f95;/);
    // The orbiting “Get a glimpse of all you could be” section is gone: its line moved up here.
    expect(page).not.toMatch(/GlimpseSection|Get a glimpse of all/);
  });
});
