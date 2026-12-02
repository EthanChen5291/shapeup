import { Fraunces } from 'next/font/google';

// The app's display serif, preloaded.
//
// The root layout declares the same face (that is where the --font-fraunces variable every
// page uses comes from) but with `preload: false`: declared there with preload on, Next
// preloads its two files (about 260 KB, the heaviest fonts on the site) on EVERY route,
// including the landing page, which does not draw a letter of it above the fold. A font is
// preloaded on the routes whose layout or page imports the module that calls its loader, so
// the routes that do open on this serif (the dashboard, the studio, pricing, the legal pages,
// the barber pages) import this module: same files, fetched early there, and only there.
//
// (The options must match the root layout's, variable aside, so both resolve to the same files.)
export const frauncesPreloaded = Fraunces({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  axes: ['SOFT', 'WONK', 'opsz'],
  display: 'swap',
  preload: true,
});
