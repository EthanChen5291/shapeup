'use client';

import type { KeyboardEvent, ReactNode } from 'react';

/**
 * One settings line: label (and an optional description) on the left, its
 * control on the right. `children` render underneath, inside the same divider
 * (an error, an expanding note). `stack` puts the control under the label on
 * phones, for controls too wide to share the row. Styles: `.set-*` in globals.css.
 */
export function SettingRow({ label, description, control, danger, stack, children }: {
  label: string;
  description?: ReactNode;
  control?: ReactNode;
  danger?: boolean;
  stack?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={`set-row${danger ? ' set-row--danger' : ''}${stack ? ' set-row--stack' : ''}`}>
      <div className="set-row__main">
        <div className="set-row__text">
          <div className="set-row__label">{label}</div>
          {description && <div className="set-row__desc">{description}</div>}
        </div>
        {control && <div className="set-row__control">{control}</div>}
      </div>
      {children}
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

/**
 * Single-choice segmented control. It is a radio group: one tab stop, and the
 * arrow keys move the choice (wrapping at the ends).
 */
export function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const index = options.findIndex(o => o.value === value);
    const next = options[(index + step + options.length) % options.length];
    onChange(next.value);
    e.currentTarget.querySelector<HTMLElement>(`[data-value="${next.value}"]`)?.focus();
  };

  return (
    <div role="radiogroup" aria-label={label} className="set-seg" onKeyDown={onKeyDown}>
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          data-value={o.value}
          className="set-seg__opt"
          onClick={() => onChange(o.value)}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}
