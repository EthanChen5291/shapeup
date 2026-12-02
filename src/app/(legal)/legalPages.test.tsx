import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

import { legalPages } from './legalPages';
import { BIOMETRIC_CONSENT_VERSION } from '@convex/lib/biometricConsent';

const text = (slug: string) => renderToStaticMarkup(<>{legalPages[slug].body}</>).replace(/<[^>]+>/g, ' ').replace(/&#x27;|&apos;/g, "'").replace(/\s+/g, ' ');

describe('who a hair edit\'s photo is sent to', () => {
  // A hair edit sends the face photo to the image model, which runs at Google or at fal
  // (lib/hairEdit's IMAGE_EDIT_PROVIDER). Both notices have to say so.
  it.each(['privacy', 'biometric-notice'])('the %s page names the photo, Google Gemini and fal', (slug) => {
    const page = text(slug);
    expect(page).toMatch(/face photo/i);
    expect(page).toContain('Google Gemini');
    expect(page).toContain('fal (fal.ai)');
  });

  it('the privacy policy says both providers\' terms apply', () => {
    expect(text('privacy')).toContain("Google's and fal's data use, retention, and opt-out terms apply");
  });
});

describe('the biometric notice and the version users accept', () => {
  it('the notice\'s date is the version\'s: a consent records the notice that was on the page', () => {
    expect(BIOMETRIC_CONSENT_VERSION).toBe(`biometric-notice-${legalPages['biometric-notice'].updated}`);
  });
});
