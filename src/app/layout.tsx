import type { Metadata, Viewport } from 'next';
import { SITE_URL } from '@/lib/site';
import { ClerkProvider } from '@clerk/nextjs';
import { Fraunces, DM_Sans, Geist, Hanken_Grotesk, IBM_Plex_Mono, JetBrains_Mono, Montserrat, Overpass } from 'next/font/google';
import { ConvexClerkProvider } from '@/components/shared/ConvexClerkProvider';
import { PostHogProvider } from '@/components/shared/PostHogProvider';
import { GhostHandoffProvider } from '@/components/studio/GhostHandoff';
import { SettingsProvider } from '@/contexts/SettingsContext';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import './globals.css';

const clerkPublishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

// Not preloaded from here: that would fetch its two heavy files first on every route, the
// landing page included, which opens on other faces. The routes that open on this serif
// preload it themselves (lib/preloadFraunces, imported by their layouts).
const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
  style: ['normal', 'italic'],
  axes: ['SOFT', 'WONK', 'opsz'],
  display: 'swap',
  preload: false,
});

// Variable font (no fixed weights), like the faces below: one file for every weight the app uses
// (400 to 700). (Asked for as four fixed weights, the dev server's font download kept failing and
// it fell back to Arial; production was not affected.)
const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dmsans',
  display: 'swap',
});

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains',
  weight: ['400', '500'],
  display: 'swap',
});

// Variable font (no fixed weights): the barber card uses 650 as well as 700/800,
// and one variable file replaces both the static weights and the old 676 KB TTF.
const montserrat = Montserrat({
  subsets: ['latin'],
  variable: '--font-montserrat',
  display: 'swap',
});

// The landing page's display face (headlines). Variable font, so one file covers every weight.
const geist = Geist({
  subsets: ['latin'],
  variable: '--font-geist',
  display: 'swap',
});

// The sign-in card's face (components/SignUpWidget), wherever the card appears. Variable font.
// The lettering on the landing's signs (the lane's facts): the open reading of the US highway signs' alphabet.
// (Not preloaded: the signs are several screens down the landing page, and the browser fetches
// the face as soon as the page is laid out anyway, without holding up what is on screen first.)
// The "Press send" cue under the landing demo's send button (.reel-cue); below the fold, so not preloaded.
const plexMono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['500'], variable: '--font-plex-mono', display: 'swap', preload: false });
const overpass = Overpass({ subsets: ['latin'], weight: ['800', '900'], variable: '--font-overpass', display: 'swap', preload: false });
const hanken = Hanken_Grotesk({
  subsets: ['latin'],
  variable: '--font-hanken',
  display: 'swap',
});

export const metadata: Metadata = {
  // (www: the bare domain redirects there, so links and previews should name it.)
  metadataBase: new URL(SITE_URL),
  // (The tab says the name and no more. Other pages put theirs before it: "Pricing | ShapeUp".)
  title: 'ShapeUp',
  description: 'An AI barber. Your sharpest cut yet.',
  alternates: { canonical: './' },
  openGraph: {
    type: 'website',
    title: 'ShapeUp',
    description: 'An AI barber. Your sharpest cut yet.',
    url: './',
    siteName: 'ShapeUp',
    // The share card (public/og.jpg, 1200x630: the landing's headline beside the hero's head).
    images: [{ url: '/og.jpg', width: 1200, height: 630, alt: 'ShapeUp: test-drive your next cut.' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ShapeUp',
    description: 'An AI barber. Your sharpest cut yet.',
    images: ['/og.jpg'],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider
      publishableKey={clerkPublishableKey}
      // Point Clerk at our own routes (which render <SignUpWidget />) so any time
      // Clerk needs to send the user to "sign in / sign up" — e.g. the fallback
      // during the Google OAuth callback — it uses our UI instead of Clerk's
      // hosted Account Portal.
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/dashboard"
      signUpFallbackRedirectUrl="/dashboard"
    >
      <html lang="en" className={`${fraunces.variable} ${dmSans.variable} ${jetbrains.variable} ${montserrat.variable} ${geist.variable} ${hanken.variable} ${overpass.variable} ${plexMono.variable}`} suppressHydrationWarning>
        <head>
          {/* Apply the stored (or default dark) theme before first paint so app routes never flash light. */}
          <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        </head>
        {/* Extensions (Grammarly, wallets) add data-* attributes to the body element before React
            hydrates; the warning is theirs, not ours. Attributes only: children still check. */}
        <body style={{ fontFamily: 'var(--font-dmsans), system-ui, sans-serif' }} suppressHydrationWarning>
          <style>{`
            .font-display { font-family: var(--font-fraunces), Georgia, serif !important; font-variation-settings: 'SOFT' 50, 'WONK' 1, 'opsz' 144; }
            .font-serif   { font-family: var(--font-fraunces), Georgia, serif !important; font-variation-settings: 'SOFT' 30, 'opsz' 14; }
            .font-sans    { font-family: var(--font-dmsans), system-ui, sans-serif !important; }
            .font-mono    { font-family: var(--font-jetbrains), ui-monospace, monospace !important; }
          `}</style>
          <PostHogProvider>
            <ConvexClerkProvider>
              <SettingsProvider>
                <GhostHandoffProvider>
                  {children}
                </GhostHandoffProvider>
              </SettingsProvider>
            </ConvexClerkProvider>
          </PostHogProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
