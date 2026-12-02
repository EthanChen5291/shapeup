// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import BiometricConsentDialog from './BiometricConsentDialog';

afterEach(() => cleanup());

describe('BiometricConsentDialog', () => {
  it('promises only what is true of the photo: never sold, and sent only to the services that build the preview', () => {
    render(<BiometricConsentDialog onAccept={vi.fn()} onCancel={vi.fn()} />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('We never sell your face data.');
    expect(text).toContain('It only goes to the services that build your preview.');
    // The notice names outside processors (the image model's host, storage), so the dialog
    // must not say the photo is never shared.
    expect(text).not.toMatch(/never sell or share/i);
  });

  it('links to the notice it asks consent under, and reports the choice', () => {
    const onAccept = vi.fn(), onCancel = vi.fn();
    render(<BiometricConsentDialog onAccept={onAccept} onCancel={onCancel} />);
    expect(screen.getByRole('link', { name: /privacy policy/i })).toHaveAttribute('href', '/privacy');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
