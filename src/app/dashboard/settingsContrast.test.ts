import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Settings is plain rows on the floor itself (no cards), so its text sits
// straight on the floor colour: --cream in light mode, #1e1e21 in dark (set on
// the floor in dashboard/page.tsx). This reads the real values from globals.css
// and checks WCAG AA for the small text that is easiest to get wrong.
const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
const page = readFileSync(join(process.cwd(), 'src/app/dashboard/page.tsx'), 'utf8');

function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`missing rule: ${selector}`);
  return css.slice(start, css.indexOf('}', start));
}
function token(source: string, name: string): string {
  const m = source.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`${name} not found`);
  return m[1];
}
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const light = block('.settings-floor');
const dark = block('html.dark .settings-floor');
const LIGHT_FLOOR = token(css, '--cream'); // the base palette's --cream
const DARK_FLOOR = '#1e1e21';

describe('settings floor text contrast', () => {
  it('the floor colours this test assumes are the ones the page sets', () => {
    expect(page).toContain("background: isDark ? '#1e1e21' : 'var(--cream)'");
  });

  it('row descriptions pass AA in light mode', () => {
    expect(contrast(token(light, '--set-muted'), LIGHT_FLOOR)).toBeGreaterThanOrEqual(4.5);
  });

  it('row descriptions pass AA in dark mode', () => {
    expect(contrast(token(dark, '--set-muted'), DARK_FLOOR)).toBeGreaterThanOrEqual(4.5);
  });

  it('the Delete account label passes AA in both modes', () => {
    expect(contrast(token(css, '--cherry'), LIGHT_FLOOR)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(dark, '--cherry'), DARK_FLOOR)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('settings selection', () => {
  it('marks the chosen segment with a raised thumb, not an accent fill', () => {
    const checked = block('.set-seg__opt[aria-checked="true"]');
    expect(checked).toMatch(/background:\s*var\(--set-thumb\)/);
    expect(checked).not.toMatch(/--(denim|moss|terracotta|mustard|caramel|tomato)/);
  });
});
