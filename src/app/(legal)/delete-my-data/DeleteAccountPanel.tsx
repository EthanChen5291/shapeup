'use client';

import { useUser } from '@clerk/nextjs';
import { useState } from 'react';
import SignUpWidget from '@/components/shared/SignUpWidget';

export function DeleteAccountPanel() {
  const { isSignedIn } = useUser();
  const [confirmation, setConfirmation] = useState('');
  const [status, setStatus] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const canDelete = isSignedIn && confirmation === 'DELETE';

  const handleDelete = async () => {
    if (!canDelete) return;
    setStatus('working');
    setMessage('');
    const res = await fetch('/api/account/delete', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus('error');
      setMessage(data.error ?? 'Deletion failed. Please contact support.');
      return;
    }
    setStatus('done');
    setMessage('Your account deletion request was processed. You may need to refresh or sign in again if this browser still has an old session.');
  };

  return (
    <section className="legal-delete" aria-labelledby="delete-account-heading">
      <h2 id="delete-account-heading">Delete account and data</h2>
      <p>
        This attempts to delete your Convex account records, owned project/session metadata, S3 scan images and derived
        PLY/SPLAT assets, then your Clerk account. Type DELETE to confirm.
      </p>
      {/* Signed out (and known to be: not while it is still being found out), the way in is here,
          in the box: signing in comes back to this page, and the rest of the box wakes up. */}
      {isSignedIn === false && (
        <div className="legal-delete__signin">
          <p className="legal-delete__note">
            Sign in first so ShapeUp can identify which account to delete.
          </p>
          <SignUpWidget large onEnter={() => {}} redirectUrlComplete="/delete-my-data" focusEmail={false} />
        </div>
      )}
      <label className="legal-delete__field">
        <span className="legal-delete__label">Type DELETE to confirm</span>
        <input
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          placeholder="DELETE"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className="legal-delete__input"
        />
      </label>
      <button
        type="button"
        disabled={!canDelete || status === 'working'}
        onClick={handleDelete}
        className="legal-delete__button"
      >
        {status === 'working' ? 'Deleting...' : 'Delete my account and data'}
      </button>
      {/* (Always there, so a screen reader is told when the words arrive.) */}
      <p role="status" className="legal-delete__status" hidden={!message}>{message}</p>
    </section>
  );
}
