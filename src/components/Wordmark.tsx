// The brand's name as it is written everywhere: "shapeup", lower case, the "up" in tomato,
// in the landing page's heavy letter (.wordmark in globals.css). One component, so the landing page, the
// app, the pricing, contact and legal pages cannot drift apart again (there were four
// different treatments). The mark beside it (the comb) is the caller's: its size and motion
// differ from page to page.

export function Wordmark({ size, onDark = false, className = '' }: {
  /** Letter size in px. Default: the landing nav's (30px, 22px on a phone: .wordmark). */
  size?: number;
  /** On a dark surface that is dark in both themes: a fixed cream, not the theme's ink. */
  onDark?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`wordmark ${className}`.trim()}
      style={{ display: 'inline-block', margin: 0, color: onDark ? '#fff8ea' : 'var(--ink)', ...(size ? { fontSize: size } : {}) }}
    >
      shape<em style={{ color: 'var(--tomato)' }}>up</em>
    </span>
  );
}
