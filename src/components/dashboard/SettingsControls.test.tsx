// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Segmented, SettingRow } from './SettingsControls';

afterEach(() => cleanup());

const QUALITY = [
  { value: 'performance', label: 'Performance' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'high', label: 'High' },
] as const;

function renderQuality(value: 'performance' | 'balanced' | 'high', onChange = vi.fn()) {
  render(<Segmented label="Render Quality" options={[...QUALITY]} value={value} onChange={onChange} />);
  return onChange;
}

describe('Segmented', () => {
  it('is a labelled radio group with exactly the current value checked', () => {
    renderQuality('balanced');
    expect(screen.getByRole('radiogroup', { name: 'Render Quality' })).toBeInTheDocument();
    const checked = screen.getAllByRole('radio').filter(r => r.getAttribute('aria-checked') === 'true');
    expect(checked.map(r => r.textContent)).toEqual(['Balanced']);
  });

  it('keeps a single tab stop, on the checked option', () => {
    renderQuality('high');
    expect(screen.getAllByRole('radio').map(r => r.tabIndex)).toEqual([-1, -1, 0]);
  });

  it('reports the clicked option', () => {
    const onChange = renderQuality('balanced');
    fireEvent.click(screen.getByRole('radio', { name: 'High' }));
    expect(onChange).toHaveBeenCalledWith('high');
  });

  it('moves the choice with the arrow keys and wraps at both ends', () => {
    const onChange = renderQuality('high');
    const group = screen.getByRole('radiogroup');
    fireEvent.keyDown(group, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('performance');
    fireEvent.keyDown(group, { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('balanced');
  });

  it('ignores other keys', () => {
    const onChange = renderQuality('balanced');
    fireEvent.keyDown(screen.getByRole('radiogroup'), { key: 'Enter' });
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('SettingRow', () => {
  it('shows the label, description, control and anything placed underneath', () => {
    render(
      <SettingRow label="Username" description="Shown on your account" control={<button>Edit</button>}>
        <p>Name already taken</p>
      </SettingRow>,
    );
    expect(screen.getByText('Username')).toBeInTheDocument();
    expect(screen.getByText('Shown on your account')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByText('Name already taken')).toBeInTheDocument();
  });

  it('marks danger and stacking rows for the stylesheet', () => {
    const { container } = render(<SettingRow label="Delete account" danger stack />);
    expect(container.firstElementChild).toHaveClass('set-row', 'set-row--danger', 'set-row--stack');
  });
});
