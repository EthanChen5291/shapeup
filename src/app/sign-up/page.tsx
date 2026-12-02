'use client';

import { useEffect } from 'react';
import { useUser } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import SignUpWidget from '@/components/shared/SignUpWidget';
import { useT } from '@/lib/i18n';

export default function SignUpPage() {
  const { isSignedIn } = useUser();
  const router = useRouter();
  const t = useT();

  // Already signed in? Skip the form entirely.
  useEffect(() => {
    if (isSignedIn) router.replace('/dashboard');
  }, [isSignedIn, router]);

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'var(--ink, #14100c)',
      }}
    >
      {/* The card has no heading of its own: one for screen readers and the page outline. */}
      <h1 className="sr-only">{t('Sign up')}</h1>
      <SignUpWidget onEnter={() => router.push('/dashboard')} redirectUrlComplete="/dashboard" />
    </main>
  );
}
