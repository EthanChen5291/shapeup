'use client';

// The options tried on the landing page that did not (or did) ship: the hero's words and fonts,
// the how-it-works demo, the grounds, the problem story. The page renders from a choice among them
// (see heroLabView and its use in LandingPage); the default choice is the page as shipped.
// There was a corner panel for stepping through them in development; it is gone. What is left is
// useHeroLabChoice: in development a choice can still be put in this browser's storage, which is
// how the browser tests reach the options that did not ship. Once the page is settled, write the
// winners into the page and delete the options that lost, and this file with them.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export interface HeroLabFont {
  id: string;
  label: string;
  /** CSS font-family. */
  family: string;
  style: 'italic' | 'normal';
  weight: number;
  /** Size relative to the shipped text, for faces that run small or large. */
  scale?: number;
  /** Tracking (em) and, for variable faces with their own axes, the axis settings. */
  spacing?: number;
  variation?: string;
}

export interface HeroLabCopy {
  id: string;
  label: string;
  /** The lines as they are set on the page (one or two). */
  lines: string[];
}

/**
 * The faces the app does not already load, as family specs for the Google Fonts CSS API. One
 * entry per family (every weight and style any option uses), because the API rejects a family
 * listed twice.
 */
const GOOGLE: Record<string, string> = {
  'Instrument Serif': 'Instrument+Serif:ital@0;1',
  Newsreader: 'Newsreader:ital,opsz,wght@0,6..72,400;1,6..72,400',
  'Source Serif 4': 'Source+Serif+4:ital,opsz,wght@0,8..60,400;1,8..60,400',
  Lora: 'Lora:ital,wght@0,400;1,400',
  'Playfair Display': 'Playfair+Display:ital,wght@0,400;0,800;1,400;1,800',
  'Young Serif': 'Young+Serif',
  Gloock: 'Gloock',
  'DM Serif Display': 'DM+Serif+Display:ital@0;1',
  Inter: 'Inter:wght@400;500;800',
  'Instrument Sans': 'Instrument+Sans:wght@400;500',
  'Hanken Grotesk': 'Hanken+Grotesk:wght@400;500',
  Manrope: 'Manrope:wght@500',
  'Plus Jakarta Sans': 'Plus+Jakarta+Sans:wght@500',
  Outfit: 'Outfit:wght@400;700',
  Onest: 'Onest:wght@400;500',
  'Bricolage Grotesque': 'Bricolage+Grotesque:opsz,wght@12..96,500;12..96,800',
  Figtree: 'Figtree:wght@500',
  Nunito: 'Nunito:wght@600',
  'Space Grotesk': 'Space+Grotesk:wght@500;700',
  Syne: 'Syne:wght@800',
  Unbounded: 'Unbounded:wght@700',
  Caveat: 'Caveat:wght@500;700', // the stat's hand-written caption (STAT_TEXTS)
  // The signs' lettering (SIGN_FONTS).
  Overpass: 'Overpass:wght@800;900',
  'Barlow Condensed': 'Barlow+Condensed:wght@700;800',
  'Archivo Black': 'Archivo+Black',
  Anton: 'Anton',
  'Bebas Neue': 'Bebas+Neue',
  Oswald: 'Oswald:wght@700',
};
export const HERO_LAB_FONTS_CSS = `https://fonts.googleapis.com/css2?${Object.values(GOOGLE).map((spec) => `family=${spec}`).join('&')}&display=swap`;

// On the landing page --font-fraunces is re-pointed at Geist (see "Landing type" in globals.css);
// the serif itself is --font-fraunces-real.
const FRAUNCES = 'var(--font-fraunces-real), Georgia, serif';
const GEIST = 'var(--font-geist), system-ui, sans-serif';
const MONTSERRAT = 'var(--font-montserrat), Montserrat, sans-serif';
const serif = (name: string) => `"${name}", Georgia, serif`;
const sans = (name: string) => `"${name}", system-ui, sans-serif`;

/** In every list the first option is what the page ships with. */
export const SUB_FONTS: HeroLabFont[] = [
  { id: 'montserrat', label: 'Montserrat (current)', family: MONTSERRAT, style: 'normal', weight: 500 },
  { id: 'fraunces-italic', label: 'Fraunces italic', family: FRAUNCES, style: 'italic', weight: 400, variation: "'SOFT' 30, 'opsz' 14" },
  { id: 'fraunces', label: 'Fraunces upright', family: FRAUNCES, style: 'normal', weight: 400, variation: "'SOFT' 30, 'opsz' 14" },
  // Editorial serifs: the "Instrument Serif over a clean sans" look of current product sites.
  { id: 'instrument-serif', label: 'Instrument Serif italic', family: serif('Instrument Serif'), style: 'italic', weight: 400, scale: 1.14 },
  { id: 'newsreader', label: 'Newsreader italic', family: serif('Newsreader'), style: 'italic', weight: 400, scale: 1.04 },
  { id: 'source-serif', label: 'Source Serif 4 italic', family: serif('Source Serif 4'), style: 'italic', weight: 400 },
  { id: 'lora', label: 'Lora italic', family: serif('Lora'), style: 'italic', weight: 400 },
  { id: 'playfair', label: 'Playfair Display italic', family: serif('Playfair Display'), style: 'italic', weight: 400 },
  { id: 'young-serif', label: 'Young Serif', family: serif('Young Serif'), style: 'normal', weight: 400, scale: 0.96 },
  // The sans faces modern product sites run on (or free stand-ins for the paid ones).
  { id: 'geist', label: 'Geist (Vercel)', family: GEIST, style: 'normal', weight: 400 },
  { id: 'inter', label: 'Inter (Linear)', family: sans('Inter'), style: 'normal', weight: 400, scale: 0.97 },
  { id: 'hanken', label: 'Hanken Grotesk (Söhne-like)', family: sans('Hanken Grotesk'), style: 'normal', weight: 400 },
  { id: 'instrument-sans', label: 'Instrument Sans', family: sans('Instrument Sans'), style: 'normal', weight: 400 },
  { id: 'outfit', label: 'Outfit', family: sans('Outfit'), style: 'normal', weight: 400 },
  { id: 'manrope', label: 'Manrope', family: sans('Manrope'), style: 'normal', weight: 500, scale: 0.97 },
  { id: 'jakarta', label: 'Plus Jakarta Sans', family: sans('Plus Jakarta Sans'), style: 'normal', weight: 500, scale: 0.96 },
  { id: 'onest', label: 'Onest', family: sans('Onest'), style: 'normal', weight: 400 },
  { id: 'dm-sans', label: 'DM Sans', family: 'var(--font-dmsans), system-ui, sans-serif', style: 'normal', weight: 500 },
  { id: 'bricolage', label: 'Bricolage Grotesque', family: sans('Bricolage Grotesque'), style: 'normal', weight: 500 },
  { id: 'figtree', label: 'Figtree', family: sans('Figtree'), style: 'normal', weight: 500 },
  { id: 'space-grotesk', label: 'Space Grotesk', family: sans('Space Grotesk'), style: 'normal', weight: 500 },
  { id: 'nunito', label: 'Nunito', family: sans('Nunito'), style: 'normal', weight: 600 },
];

export const HEAD_FONTS: HeroLabFont[] = [
  { id: 'geist-800', label: 'Geist (current)', family: GEIST, style: 'normal', weight: 800, spacing: -0.045 },
  { id: 'fraunces-chonk', label: 'Fraunces chonk', family: FRAUNCES, style: 'normal', weight: 900, variation: "'SOFT' 100, 'WONK' 1, 'opsz' 144", spacing: -0.035 },
  { id: 'bricolage-800', label: 'Bricolage Grotesque', family: sans('Bricolage Grotesque'), style: 'normal', weight: 800, spacing: -0.03 },
  { id: 'young-serif', label: 'Young Serif', family: serif('Young Serif'), style: 'normal', weight: 400, spacing: -0.02 },
  { id: 'gloock', label: 'Gloock', family: serif('Gloock'), style: 'normal', weight: 400, spacing: -0.01 },
  { id: 'dm-serif', label: 'DM Serif Display', family: serif('DM Serif Display'), style: 'normal', weight: 400, spacing: -0.01 },
  { id: 'instrument-serif', label: 'Instrument Serif', family: serif('Instrument Serif'), style: 'normal', weight: 400, scale: 1.18, spacing: -0.02 },
  { id: 'playfair-800', label: 'Playfair Display italic', family: serif('Playfair Display'), style: 'italic', weight: 800, spacing: -0.02 },
  { id: 'inter-800', label: 'Inter (Linear)', family: sans('Inter'), style: 'normal', weight: 800, spacing: -0.045 },
  { id: 'outfit-700', label: 'Outfit', family: sans('Outfit'), style: 'normal', weight: 700, spacing: -0.03 },
  { id: 'space-grotesk-700', label: 'Space Grotesk', family: sans('Space Grotesk'), style: 'normal', weight: 700, spacing: -0.04 },
  { id: 'syne', label: 'Syne', family: sans('Syne'), style: 'normal', weight: 800, spacing: -0.03 },
  { id: 'unbounded', label: 'Unbounded', family: sans('Unbounded'), style: 'normal', weight: 700, scale: 0.8, spacing: -0.03 },
];

export const HEADLINES: HeroLabCopy[] = [
  { id: 'test-drive', label: 'test-drive your next cut. (current)', lines: ['test-drive', 'your next cut.'] },
  { id: 'try-it-on', label: 'try it on before the chair.', lines: ['try it on', 'before the chair.'] },
  { id: 'see-the-cut', label: 'see the cut before the cut.', lines: ['see the cut', 'before the cut.'] },
  { id: 'know-the-cut', label: 'know the cut before you sit.', lines: ['know the cut', 'before you sit.'] },
  { id: 'on-you-first', label: 'your next cut, on you first.', lines: ['your next cut,', 'on you first.'] },
  { id: 'show-it', label: "show it, don't describe it.", lines: ['show it,', "don't describe it."] },
  { id: 'preview', label: 'preview your next cut.', lines: ['preview', 'your next cut.'] },
  { id: 'in-3d', label: 'pick your cut in 3D.', lines: ['pick your cut', 'in 3D.'] },
];

export const SUBTITLES: HeroLabCopy[] = [
  // (As shipped the page sets “you” in blue; these plain lines are only what the lab lists and compares against.)
  { id: 'imagination', label: 'endless imagination for who “you” could be. (current)', lines: ['endless imagination for who “you” could be.'] },
  { id: 'one-selfie', label: 'Take one selfie and see 100+ …', lines: ['Take one selfie and see 100+ haircuts on your head!', 'Walk into the barber knowing exactly what you want.'] },
  { id: 'in-3d', label: 'One selfie. 100+ haircuts, in 3D …', lines: ['One selfie. 100+ haircuts, in 3D, on your own head.', 'Show your barber exactly what you mean.'] },
  { id: 'model', label: 'Try 100+ cuts on a 3D model …', lines: ['Try 100+ cuts on a 3D model of your own head.', 'Then show your barber the one you picked.'] },
  { id: 'snap-turn', label: 'Snap a selfie, turn your head …', lines: ['Snap a selfie, turn your head in 3D, try on 100+ cuts.', 'Walk in knowing what you want.'] },
  { id: 'every-angle', label: 'See how a cut looks on you …', lines: ['See how a cut looks on you, from every angle,', 'before anyone picks up the clippers.'] },
  { id: 'stop-describing', label: 'Stop describing haircuts …', lines: ['Stop describing haircuts. Start showing them.', 'One selfie is all it takes.'] },
  { id: 'free', label: '100+ haircuts on your own head …', lines: ['100+ haircuts on your own head, from one selfie.', 'Free to try.'] },
];

/** The two builds of the "how it works" section, to compare side by side. */
export const HOW_IT_WORKS = [
  { id: 'reel', label: 'Scroll rack (current)' },
  { id: 'cards', label: 'Three step cards (before)' },
];

/** How the scroll demo's head moves and its cuts change (HowItWorksReel's `motion`; lib/demoScript). */
export const DEMO_MOTIONS = [
  { id: 'press', label: 'Press send: the head turns by itself, a press changes the cut (current)' },
  { id: 'scroll-steady', label: 'Scroll, steady: turns by itself, scroll changes the cut' },
  { id: 'whip', label: 'Scroll, spin: holds each cut, whips round to change' },
  { id: 'sway', label: 'Scroll, sway: faces forward, the cut wipes on in place' },
  { id: 'turntable', label: 'Scroll, turntable: scroll turns the head, cuts change on the way' },
];
/** The script's name (lib/demoScript's ReelMotion) for each scroll option. The ids differ where a
    browser may remember one from when it was the page's own motion ('spin', then 'steady'): a
    remembered id that is no longer listed falls back to the page's own. */
const SCROLL_MOTIONS: Record<string, string> = { 'scroll-steady': 'steady', whip: 'spin', sway: 'sway', turntable: 'turntable' };

/** The looks the scroll demo can be dressed in (HowItWorksReel's `variant`). */
export const DEMO_STYLES = [
  { id: 'studio', label: 'Studio: square, warm light, numbered (current)' },
  { id: 'sticker', label: 'Sticker: tilted sheet' },
  { id: 'gallery', label: 'Gallery: a print with its caption' },
  { id: 'night', label: 'Night: dark stretch, lit sheet' },
];

/** What the problem section sits on (data-ground on .problem and .problem-band in globals.css).
    The pictures are in public/landing_grounds. The shipped one is the sky, which is not first in the list: paper,
    the page before any of these, stays there as the plain one to compare against. */
export const GROUNDS = [
  { id: 'paper', label: 'Paper: no picture' },
  { id: 'sky', label: 'Sky: clouds across the whole section (current)' },
  { id: 'tapestry', label: 'Tapestry: a floral mat round a white sheet' },
];

/** Whether the problem section tells its story in hand-drawn doodles (MessageThread, DoodleLane). */
export const STORIES = [
  { id: 'doodles', label: 'Doodles: thought bubbles and the walk (current)' },
  { id: 'plain', label: 'Plain: no drawings beside the bubbles' },
];

/** How the problem lane's figure and its words are set (StatLane's `text`). */
export const STAT_TEXTS = [
  { id: 'plate', label: 'Safety plate: green sign, number in its left cell (current)' },
  { id: 'stack', label: 'Stack: big number, caption under it, on the sky' },
  { id: 'poster', label: 'Poster: grainy print, number over a green band' },
  { id: 'road', label: 'Road sign: red disc seen from below' },
  { id: 'sentence', label: 'Sentence: one headline line, number in blue' },
  { id: 'card', label: 'Card: on a white card, like the reply bubble' },
  { id: 'hand', label: 'Hand: caption written by hand' },
];

/** The lettering on the lane's signs (the sign looks of STAT_TEXTS), each fitted to a sign's
    proportions, not only swapped in: `scale` is how much larger a number is set where its width
    is what holds it (a narrow face has room to be larger), `caption` the same for the captions,
    `stretch` how much the letters are widened sideways, `track` the letter-spacing added (em).
    `heavy` is the weight of the poster's number, the heaviest the face has. All from Google
    Fonts: Overpass is the open reading of the US highway signs' alphabet, Barlow Condensed is
    drawn after California's plates and road signs, the rest are poster faces. */
export interface SignFont { id: string; label: string; family: string; weight: number; heavy: number; scale: number; caption: number; stretch: number; track: number; /** How tall its capitals are beside Montserrat's: a taller face is set that much smaller where a sign's height holds the number. */ tall: number }
export const SIGN_FONTS: SignFont[] = [
  // (The shipped one: the page's own copy of it, layout.tsx's --font-overpass. Its fit is also what the stylesheet gives the problem section, for when nothing is picked.)
  { id: 'overpass', label: 'Overpass: highway-sign letters (current)', family: 'var(--font-overpass), "Overpass", system-ui, sans-serif', weight: 800, heavy: 900, scale: 1.08, caption: 1.05, stretch: 1, track: 0.01, tall: 1 },
  { id: 'montserrat', label: 'Montserrat', family: MONTSERRAT, weight: 800, heavy: 900, scale: 1, caption: 1, stretch: 1, track: 0, tall: 1 },
  { id: 'barlow', label: 'Barlow Cond: plate and road-sign letters, narrow', family: sans('Barlow Condensed'), weight: 700, heavy: 800, scale: 1.3, caption: 1.2, stretch: 1.08, track: 0.02, tall: 1 },
  { id: 'archivo', label: 'Archivo Black: wide, heavy grotesque', family: sans('Archivo Black'), weight: 400, heavy: 400, scale: 0.82, caption: 0.95, stretch: 1, track: -0.01, tall: 1 },
  { id: 'anton', label: 'Anton: tall, heavy, narrow', family: sans('Anton'), weight: 400, heavy: 400, scale: 1.1, caption: 1.12, stretch: 1.1, track: 0.03, tall: 1.24 },
  { id: 'bebas', label: 'Bebas Neue: narrow capitals', family: sans('Bebas Neue'), weight: 400, heavy: 400, scale: 1.4, caption: 1.3, stretch: 1.08, track: 0.03, tall: 1 },
  { id: 'oswald', label: 'Oswald: narrow gothic', family: sans('Oswald'), weight: 700, heavy: 700, scale: 0.92, caption: 1.1, stretch: 1, track: 0.015, tall: 1.36 },
];
/** How the first fact comes in behind the client (the stylesheet's entrances: data-sign-enter on
    the problem section). */
export const SIGN_ENTERS = [
  { id: 'mist-long', label: 'Long mist: a cloudy edge trailing him a long way, rising from his head (current)' },
  { id: 'mist', label: 'Mist: the same, a shorter trail' },
  { id: 'cut', label: 'Cut: a hard edge at his middle' },
  { id: 'soft', label: 'Soft: a straight soft edge' },
  { id: 'fog', label: 'Fog: a long fade across the whole sign' },
];

/** The stylesheet that brings the other sign fonts in (Google Fonts). The page linked it while
    its sign switches were up; the choice is made (Overpass, the page's own), so nothing links
    it now: a face picked by a stored choice shows only if this is linked again. */
export const SIGN_FONTS_CSS = `https://fonts.googleapis.com/css2?${['Barlow Condensed', 'Archivo Black', 'Anton', 'Bebas Neue', 'Oswald'].map((name) => `family=${GOOGLE[name]}`).join('&')}&display=swap`;
/** A sign font as the stylesheet reads it (custom properties, set over the lane). */
export const signFontVars = (font: SignFont): Record<string, string> => ({ '--sign-font': font.family, '--sign-weight': String(font.weight), '--sign-heavy': String(font.heavy), '--sign-scale': String(font.scale), '--sign-cap': String(font.caption), '--sign-stretch': String(font.stretch), '--sign-track': `${font.track}em`, '--sign-tall': String(font.tall) });

/** The lane's ground line under the walkers (StatLane's `line`). */
export const LANE_LINES = [
  { id: 'drawn', label: 'Drawn: plain black stroke (current)' },
  { id: 'thin', label: 'Thin white: the pen line, white' },
  { id: 'thin-black', label: 'Thin black: the pen line, black' },
];

/** The white line between the problem story's thread and its walkers (ProblemStory's `rule`). */
export const RULE_LINES = [
  { id: 'none', label: 'None: no line (current)' },
  { id: 'thin', label: 'Thin: tapered pen line' },
  { id: 'plain', label: 'Plain: thin ruled line' },
  { id: 'dry', label: 'Dry brush: scratchy toward the end' },
  { id: 'ink', label: 'Ink: heavy in the middle' },
];

/** The face of the hero's sign-up card (its buttons, the email box and the note under it; the
    "or" between them stays mono). Each at 400: the card's words are not bold. */
export const SIGNUP_FONTS: HeroLabFont[] = [
  { id: 'hanken', label: 'Hanken Grotesk (current)', family: 'var(--font-hanken), system-ui, sans-serif', style: 'normal', weight: 400 },
  { id: 'dm-sans', label: 'DM Sans', family: 'var(--font-dmsans-real), system-ui, sans-serif', style: 'normal', weight: 400 },
  { id: 'geist', label: 'Geist (Vercel)', family: GEIST, style: 'normal', weight: 400 },
  { id: 'system', label: 'System (SF Pro on a Mac)', family: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif', style: 'normal', weight: 400 },
  { id: 'inter', label: 'Inter', family: sans('Inter'), style: 'normal', weight: 400 },
  { id: 'montserrat', label: 'Montserrat', family: MONTSERRAT, style: 'normal', weight: 400 },
  { id: 'instrument-sans', label: 'Instrument Sans', family: sans('Instrument Sans'), style: 'normal', weight: 400 },
  { id: 'onest', label: 'Onest', family: sans('Onest'), style: 'normal', weight: 400 },
];

export interface HeroLabChoice { headline: string; headFont: string; sub: string; subFont: string; how: string; demo: string; motion: string; ground: string; story: string; statText: string; signFont: string; signEnter: string; rule: string; laneLine: string; signupFont: string }
export const HERO_LAB_DEFAULT: HeroLabChoice = { headline: HEADLINES[0].id, headFont: HEAD_FONTS[0].id, sub: SUBTITLES[0].id, subFont: SUB_FONTS[0].id, how: HOW_IT_WORKS[0].id, demo: DEMO_STYLES[0].id, motion: DEMO_MOTIONS[0].id, ground: 'sky', story: STORIES[0].id, statText: STAT_TEXTS[0].id, signFont: SIGN_FONTS[0].id, signEnter: SIGN_ENTERS[0].id, rule: RULE_LINES[0].id, laneLine: LANE_LINES[0].id, signupFont: SIGNUP_FONTS[0].id };

const ROWS: { key: keyof HeroLabChoice; title: string; options: { id: string; label: string }[] }[] = [
  { key: 'headline', title: 'Headline', options: HEADLINES },
  { key: 'headFont', title: 'Headline font', options: HEAD_FONTS },
  { key: 'sub', title: 'Subtitle', options: SUBTITLES },
  { key: 'subFont', title: 'Subtitle font', options: SUB_FONTS },
  { key: 'how', title: 'How it works', options: HOW_IT_WORKS },
  { key: 'demo', title: 'Demo style', options: DEMO_STYLES },
  { key: 'motion', title: 'Demo motion', options: DEMO_MOTIONS },
  { key: 'ground', title: 'Section ground', options: GROUNDS },
  { key: 'story', title: 'Problem story', options: STORIES },
  { key: 'statText', title: 'Stat words', options: STAT_TEXTS },
  { key: 'signFont', title: 'Sign font', options: SIGN_FONTS },
  { key: 'signEnter', title: 'Sign entrance', options: SIGN_ENTERS },
  { key: 'rule', title: 'Divider line', options: RULE_LINES },
  { key: 'laneLine', title: 'Ground line', options: LANE_LINES },
  { key: 'signupFont', title: 'Sign-up font', options: SIGNUP_FONTS },
];

/** The inline style that puts a lab font on an element (its size is separate: see `scale`). */
function fontStyle(font: HeroLabFont): React.CSSProperties {
  return {
    fontFamily: font.family, fontStyle: font.style, fontWeight: font.weight,
    fontVariationSettings: font.variation ?? 'normal',
    ...(font.spacing !== undefined ? { letterSpacing: `${font.spacing}em` } : {}),
  };
}

export interface HeroLabView {
  /** The headline's two lines, or null to render the shipped (translated) ones. */
  headline: string[] | null;
  /** The headline's font and how much larger or smaller than the shipped size to set it, or null for the shipped look. */
  headFont: { style: React.CSSProperties; scale: number } | null;
  /** The subtitle's lines (one or two), or null for the shipped (translated) one. */
  sub: string[] | null;
  subFont: { style: React.CSSProperties; scale: number } | null;
  /** Show "how it works" as the three step cards it used to be, not the scroll demo. */
  stepCards: boolean;
  /** The scroll demo's look, or undefined for the shipped one. */
  demo: string | undefined;
  /** How the scroll demo's head moves, or undefined for the shipped way. */
  motion: string | undefined;
  /** What the problem section sits on: always an id from GROUNDS ("sky" as shipped). */
  ground: string;
  /** Show the drawings beside the problem section's message bubbles. */
  doodles: boolean;
  /** How the lane's words are set, or undefined for the shipped way. */
  statText: string | undefined;
  /** The signs' lettering, as custom properties to set over the lane, or undefined for the shipped face. */
  signFont: Record<string, string> | undefined;
  /** How the first fact comes in, or undefined for the shipped long mist. */
  signEnter: string | undefined;
  /** The line between the thread and the walkers, or undefined for the shipped pen line. */
  rule: string | undefined;
  /** The lane's ground line, or undefined for the shipped drawn one. */
  laneLine: string | undefined;
  /** The sign-up card's font-family, or undefined for the shipped one. */
  signupFont: string | undefined;
}

/** What the page should render for a choice. Everything is null for the default: the page as shipped. */
export function heroLabView(choice: HeroLabChoice): HeroLabView {
  const pick = <T extends { id: string }>(list: T[], id: string) => { const at = list.findIndex((o) => o.id === id); return at > 0 ? list[at] : null; };
  const font = (f: HeroLabFont | null) => (f ? { style: fontStyle(f), scale: f.scale ?? 1 } : null);
  return {
    headline: pick(HEADLINES, choice.headline)?.lines ?? null,
    headFont: font(pick(HEAD_FONTS, choice.headFont)),
    sub: pick(SUBTITLES, choice.sub)?.lines ?? null,
    subFont: font(pick(SUB_FONTS, choice.subFont)),
    stepCards: choice.how === 'cards',
    demo: pick(DEMO_STYLES, choice.demo)?.id,
    // The scroll demo's motion, or nothing for the page's own (the demo that is pressed).
    motion: SCROLL_MOTIONS[pick(DEMO_MOTIONS, choice.motion)?.id ?? ''],
    ground: GROUNDS.some((g) => g.id === choice.ground) ? choice.ground : HERO_LAB_DEFAULT.ground,
    doodles: choice.story !== 'plain',
    statText: pick(STAT_TEXTS, choice.statText)?.id,
    signFont: ((font) => (font ? signFontVars(font) : undefined))(pick(SIGN_FONTS, choice.signFont)),
    signEnter: pick(SIGN_ENTERS, choice.signEnter)?.id,
    rule: pick(RULE_LINES, choice.rule)?.id,
    laneLine: pick(LANE_LINES, choice.laneLine)?.id,
    signupFont: pick(SIGNUP_FONTS, choice.signupFont)?.family,
  };
}

// v3: the shipped options changed, so picks remembered from before would no longer mean the same thing.
const STORE = 'shapeup.heroLab.v3';
/** The event a switch sends when it has changed the stored choice. */
const CHANGED = 'shapeup:herolab';
/**
 * The choice the page renders from. It is the shipped page (HERO_LAB_DEFAULT) unless `on` (the
 * page passes: in development) and this browser's storage holds picks under STORE, e.g.
 * `localStorage.setItem('shapeup.heroLab.v3', '{"how":"cards"}')`; remove the entry to see the
 * page as shipped again. Picks that are not offered are ignored. A pick in force is named in the
 * console, so a page that differs from production says why.
 */
export function useHeroLabChoice(on: boolean): HeroLabChoice {
  const [choice, setChoice] = useState(HERO_LAB_DEFAULT);
  useEffect(() => {
    if (!on) return;
    const read = () => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORE) ?? 'null') as Partial<HeroLabChoice> | null;
      if (!saved || typeof saved !== 'object') { setChoice(HERO_LAB_DEFAULT); return; }
      const next = { ...HERO_LAB_DEFAULT };
      for (const row of ROWS) { const id = saved[row.key]; if (row.options.some((o) => o.id === id)) next[row.key] = id as string; }
      const picked = ROWS.filter((row) => next[row.key] !== HERO_LAB_DEFAULT[row.key]);
      if (!picked.length) { setChoice(HERO_LAB_DEFAULT); return; }
      // The faces the app does not already load, for a picked font.
      if (!document.querySelector('link[data-hero-lab]')) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = HERO_LAB_FONTS_CSS;
        link.setAttribute('data-hero-lab', '');
        document.head.appendChild(link);
      }
      console.info(`Landing page: not as shipped. localStorage '${STORE}' picks ${picked.map((row) => `${row.key}=${next[row.key]}`).join(', ')}. Remove the entry to see the shipped page.`);
      setChoice(next);
    } catch { /* private window or a damaged entry: the page as shipped */ }
    };
    read();
    // A switch on the page (HeroLabSwitch) has changed the stored choice: look again.
    window.addEventListener(CHANGED, read);
    return () => window.removeEventListener(CHANGED, read);
  }, [on]);
  return choice;
}

/**
 * A switch for one of the lab's rows, for development only: a small strip of buttons fixed to the
 * window's top corner, one per option. It writes the pick into this browser's storage, where
 * useHeroLabChoice reads it, and tells that hook to look again, so the page changes at once and
 * the pick is still there after a reload. The page puts one up only while an option is being
 * chosen; take it down (and the options that lost) once it is.
 */
export function HeroLabSwitch({ row: key, label, slot = 0 }: { row: keyof HeroLabChoice; label: string; /** Its place from the top, when there is more than one switch up. */ slot?: number }) {
  const row = ROWS.find((r) => r.key === key);
  const [picked, setPicked] = useState(HERO_LAB_DEFAULT[key]);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);
  useEffect(() => {
    try {
      const id = (JSON.parse(window.localStorage.getItem(STORE) ?? 'null') as Partial<HeroLabChoice> | null)?.[key];
      if (row?.options.some((o) => o.id === id)) setPicked(id as string);
    } catch { /* private window or a damaged entry: the shipped option stays marked */ }
  }, [key, row]);
  if (!row) return null;
  const pick = (id: string) => {
    setPicked(id);
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORE) ?? 'null') as Partial<HeroLabChoice> | null;
      window.localStorage.setItem(STORE, JSON.stringify({ ...(saved && typeof saved === 'object' ? saved : {}), [key]: id }));
    } catch { /* nothing to remember it in: the page still changes below, until a reload */ }
    window.dispatchEvent(new Event(CHANGED));
  };
  // Put straight into <body>: wherever the page renders it, the sections around it (the nav, the
  // hero, each with its own z-index) would otherwise lie over it and take its clicks.
  if (!host) return null;
  return createPortal(
    <div className="lab-switch" role="group" aria-label={label} style={slot ? { top: 10 + slot * 42 } : undefined}>
      <span className="lab-switch__label">{label}</span>
      {row.options.map((option) => (
        <button key={option.id} type="button" className="lab-switch__option" aria-pressed={option.id === picked} title={option.label} onClick={() => pick(option.id)}>
          {option.label.split(':')[0]}
        </button>
      ))}
    </div>,
    host,
  );
}
