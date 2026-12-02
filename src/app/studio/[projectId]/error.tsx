'use client';

import Link from 'next/link';
import { useT } from '@/lib/i18n';

// What the studio shows when a cut cannot be opened at all: most often a link whose id is not
// a real cut's (the query throws on it), which used to land on the site-wide "Something
// slipped" screen with no way on but a reload. Here the way on is back to the visitor's cuts.
export default function StudioError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  console.error('[studio-error]', error.digest ?? error.message);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--biscuit)] px-6 text-[var(--ink)]">
      <section className="max-w-md rounded-md border border-[rgba(42,32,26,0.14)] bg-[var(--cream)] p-6 text-center">
        <h1 className="font-sans text-3xl font-bold">{t("We couldn't open that cut")}</h1>
        <p className="mt-3 font-sans text-sm leading-6 text-[var(--smoke)]">
          {t('The link may be wrong, or the cut may have been deleted.')}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <Link href="/dashboard" className="inline-block rounded-md bg-[var(--tomato)] px-5 py-3 font-sans text-sm font-bold text-white">
            {t('Back to my cuts')}
          </Link>
          <button type="button" onClick={reset} className="rounded-md border border-[rgba(42,32,26,0.2)] px-5 py-3 font-sans text-sm font-bold text-[var(--ink)]">
            {t('Try again')}
          </button>
        </div>
      </section>
    </main>
  );
}
