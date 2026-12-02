// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { InlineWordmark, LogoHomeLink } from './AppUI';

afterEach(() => cleanup());

describe('the app header brand text', () => {
  it('InlineWordmark renders the shared "shapeup" wordmark, not "Shape Up"', () => {
    const { container } = render(<InlineWordmark />);
    expect(container.querySelector('.wordmark')?.textContent).toBe('shapeup');
    expect(container.textContent).not.toMatch(/shape up/i);
  });

  it('LogoHomeLink does too, and a slot still replaces it', () => {
    const { container, rerender } = render(<LogoHomeLink small />);
    expect(container.querySelector('.wordmark')?.textContent).toBe('shapeup');
    rerender(<LogoHomeLink wordmarkSlot={<span>My project</span>} />);
    expect(container.querySelector('.wordmark')).toBeNull();
    expect(container.textContent).toContain('My project');
  });
});
