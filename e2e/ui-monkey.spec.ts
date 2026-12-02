import { expect, test, type Page } from '@playwright/test';
import { fuzzRuns, rng, type Rng } from '../test/fuzz';

// A monkey on every page a stranger can reach: random clicks, typing (ordinary and nasty),
// keys, scrolling, window sizes, back/forward/reload and jumps between pages. What must hold:
//   - no uncaught error or unhandled rejection in the page, and no error React reports
//     (a boundary caught it, or the server's HTML did not match);
//   - no answer from our own server is a failure (5xx);
//   - no page ever scrolls sideways, at any size;
//   - a page behind sign-in sends a stranger to sign in, and does not fall over.
// Nothing it does can change anything anywhere: every write is stopped before it leaves the
// page. HTTP requests other than GET/HEAD are aborted (our API, Clerk, analytics), form submits
// are cancelled before React sees them, and Convex mutations and actions are dropped from its
// WebSocket (queries pass, so the pages render as they would). Links to other sites are not
// followed, and a navigation to one is aborted.
//
//   FUZZ_RUNS=20 npx playwright test e2e/ui-monkey.spec.ts --workers=1        # look harder
//   FUZZ_SEED=123 npx playwright test e2e/ui-monkey.spec.ts -g "FUZZ_SEED=123"   # replay

const SEED = Number(process.env.FUZZ_SEED);
const RUNS = fuzzRuns(2);
const STEPS = Number(process.env.FUZZ_STEPS ?? 30);
/** How long a run may go on (ms): a cold dev server compiles each page on first visit, so steps are uneven; a run stops taking new steps when this is spent. */
const BUDGET_MS = Number(process.env.FUZZ_BUDGET_MS ?? 150_000);

/** What a stranger can open. (/b/playwright-preview is the barber page the dev server serves for tests: BARBER_E2E_FIXTURE.) */
const OPEN_PAGES = [
  '/', '/', '/', '/pricing', '/contact', '/for-barbers', '/b/playwright-preview',
  '/privacy', '/terms', '/accessibility', '/acceptable-use', '/cookies', '/biometric-notice', '/delete-my-data',
  '/sign-in', '/sign-up',
];
/** What is behind sign-in (or admin): a stranger is sent to sign in. */
const SIGNED_IN_PAGES = ['/dashboard', '/barber', '/studio/not-a-project', '/admin', '/admin-admin', '/admin/feedback', '/admin/refunds'];
const SIZES = [
  { width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 1024, height: 768 }, { width: 851, height: 375 },
  { width: 768, height: 1024 }, { width: 390, height: 844 }, { width: 360, height: 640 }, { width: 1920, height: 1080 },
];
const TYPED = ['hello', 'a@b.co', 'not an email', '   ', '0', '-1', '9'.repeat(40), '💈✂️', '<script>alert(1)</script>', "Robert'); DROP TABLE users;--", 'x'.repeat(500), 'ünïcödé ✓', '\t\n'];
const KEYS = ['Tab', 'Shift+Tab', 'Enter', 'Escape', 'Space', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'PageDown', 'Home', 'End'];
/** Console errors that are the dev server's or a vendor's, not the app's: noted in a report, never a failure. */
const NOT_OURS = [/Clerk: /i, /Failed to load resource/i, /net::ERR_(ABORTED|FAILED|BLOCKED_BY_CLIENT|INTERNET_DISCONNECTED)/i, /Download the React DevTools/i, /\[Fast Refresh\]/i, /WebSocket connection to .* failed/i];
/** Console errors that are the app's, and a failure: React reporting an error it caught, or a page that did not match its server HTML. */
const OURS = [/The above error occurred/i, /Hydration failed|did not match|hydrat(ed|ion).*mismatch/i, /Uncaught/i, /Maximum update depth/i, /Each child in a list should have a unique "key"/i, /Cannot update a component .* while rendering/i];

/** Stop every write before it leaves the page (see the top of this file). */
async function writeProof(page: Page, blocked: string[]) {
  const origin = new URL(test.info().project.use.baseURL!).origin;
  await page.route('**/*', async (route) => {
    const req = route.request();
    const method = req.method();
    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') { blocked.push(`${method} ${req.url().slice(0, 120)}`); return route.abort('blockedbyclient'); }
    if (req.isNavigationRequest() && req.frame() === page.mainFrame() && new URL(req.url()).origin !== origin) { blocked.push(`leave for ${req.url().slice(0, 120)}`); return route.abort('blockedbyclient'); }
    return route.fallback();
  });
  await page.routeWebSocket(/convex\.(cloud|site)/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      if (typeof message === 'string' && /"type":"(Mutation|Action)"/.test(message)) { blocked.push(`convex ${/"udfPath":"([^"]+)"/.exec(message)?.[1] ?? 'write'}`); return; }
      server.send(message);
    });
  });
  await page.addInitScript(() => {
    window.addEventListener('submit', (e) => { e.preventDefault(); e.stopImmediatePropagation(); }, true);
  });
  return origin;
}

/** One random thing to do on the page. Returns what it did. */
async function act(page: Page, r: Rng, origin: string): Promise<string> {
  const kind = r.pick(['click', 'click', 'click', 'click', 'type', 'type', 'key', 'scroll', 'scroll', 'resize', 'back', 'reload', 'go', 'go'] as const);
  if (kind === 'click' || kind === 'type') {
    const selector = kind === 'click'
      ? 'button:not([disabled]), a[href]:not([download]), [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="menuitem"], summary, label, input[type="checkbox"], input[type="radio"], select'
      : 'input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([disabled]), textarea:not([disabled]), [contenteditable="true"]';
    // (Only what is on screen and on our own site. Picked by its place among the selector's
    // matches, never by marking it: an attribute put on the page before React has hydrated it
    // is a mismatch React reports, and the monkey would be finding its own footprints.)
    const index = await page.evaluate(({ selector, origin, pick }) => {
      const all = [...document.querySelectorAll<HTMLElement>(selector)];
      const ok = all.map((el, i) => ({ el, i })).filter(({ el }) => {
        const box = el.getBoundingClientRect();
        if (box.width < 2 || box.height < 2 || box.bottom < 0 || box.top > innerHeight || box.right < 0 || box.left > innerWidth) return false;
        const href = el instanceof HTMLAnchorElement ? el.href : '';
        return !href || (href.startsWith(origin) && !el.hasAttribute('target'));
      });
      return ok.length ? ok[Math.floor(pick * ok.length)].i : -1;
    }, { selector, origin, pick: r.next() }).catch(() => -1);
    if (index < 0) return `${kind}: nothing to ${kind}`;
    const target = page.locator(selector).nth(index);
    const label = ((await target.evaluate((el) => `${el.tagName.toLowerCase()}${el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : ''} "${(el.textContent ?? '').trim().slice(0, 30)}"`, undefined, { timeout: 1_000 }).catch(() => '?')) || '?');
    try {
      if (kind === 'click') await target.click({ timeout: 2_000, force: r.chance(0.2) });
      else { const text = r.pick(TYPED); await target.fill(text, { timeout: 2_000 }).catch(() => target.pressSequentially(text.slice(0, 40), { timeout: 2_000 })); if (r.chance(0.4)) await page.keyboard.press('Enter'); }
    } catch { return `${kind} ${label} (it would not take it)`; }
    await page.waitForTimeout(r.int(50, 600));
    return `${kind} ${label}`;
  }
  if (kind === 'key') { const key = r.pick(KEYS); await page.keyboard.press(key); await page.waitForTimeout(r.int(30, 300)); return `key ${key}`; }
  if (kind === 'scroll') { const dy = r.range(-1500, 3000); await page.mouse.wheel(0, dy); await page.waitForTimeout(r.int(50, 500)); return `scroll ${Math.round(dy)}`; }
  if (kind === 'resize') { const v = r.pick(SIZES); await page.setViewportSize(v); await page.waitForTimeout(200); return `resize ${v.width}x${v.height}`; }
  if (kind === 'back') { await page.goBack({ timeout: 10_000 }).catch(() => {}); return 'back'; }
  if (kind === 'reload') { await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {}); return 'reload'; }
  const to = r.chance(0.85) ? r.pick(OPEN_PAGES) : r.pick(SIGNED_IN_PAGES);
  await page.goto(to, { waitUntil: 'domcontentloaded' }).catch(() => {});
  return `go ${to}`;
}

for (let run = 0; run < RUNS; run++) {
  const seed = SEED + run;
  test(`a monkey on every page a stranger can reach: FUZZ_SEED=${seed}`, async ({ page }) => {
    test.setTimeout(BUDGET_MS + 90_000);
    const began = Date.now();
    const r = rng(seed);
    const blocked: string[] = [];
    const origin = await writeProof(page, blocked);
    const errors: string[] = [];
    const noted: string[] = [];
    const trail: string[] = [];
    const where = () => `FUZZ_SEED=${seed} at ${page.url().replace(origin, '')} after ${trail.slice(-6).join(' → ')}`;
    page.on('pageerror', (e) => errors.push(`${where()}: uncaught ${e.name}: ${e.message.slice(0, 200)}`));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const text = m.text();
      if (NOT_OURS.some((p) => p.test(text))) { noted.push(text.slice(0, 120)); return; }
      // (React's message is long: what did not match comes after its first lines.)
      if (OURS.some((p) => p.test(text))) errors.push(`${where()}: console: ${text.slice(0, 1500)}`);
      else noted.push(text.slice(0, 160));
    });
    page.on('response', (res) => { if (res.url().startsWith(origin) && res.status() >= 500) errors.push(`${where()}: ${res.status()} from ${res.url().replace(origin, '')}`); });
    page.on('filechooser', (chooser) => chooser.setFiles([]).catch(() => {}));
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    page.on('popup', (p) => p.close().catch(() => {}));

    const size = r.pick(SIZES);
    await page.setViewportSize(size);
    const start = r.pick(OPEN_PAGES);
    await page.goto(start, { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
    trail.push(`${size.width}x${size.height}, open ${start}`);
    const problems: string[] = [];
    for (let i = 0; i < STEPS && problems.length + errors.length < 8 && Date.now() - began < BUDGET_MS; i++) {
      trail.push(await act(page, r, origin));
      if (!page.url().startsWith(origin)) { await page.goto(r.pick(OPEN_PAGES), { waitUntil: 'domcontentloaded' }).catch(() => {}); continue; }
      await page.waitForLoadState('domcontentloaded').catch(() => {});
      // Behind sign-in: a stranger ends up on the sign-in page (or the page says to sign in), not
      // on the page. (Judged once the page has settled: straight after back or forward the
      // address can still be the entry being left.)
      const gated = (url: string) => { const path = new URL(url).pathname; return SIGNED_IN_PAGES.some((p) => path === p || path.startsWith(`${p}/`)); };
      if (gated(page.url())) {
        await page.waitForURL((u) => /sign-in|sign-up/.test(u.pathname) || !gated(u.href), { timeout: 15_000 }).catch(() => {});
        const shown = await page.evaluate(() => document.body.innerText.slice(0, 2000)).catch(() => '');
        if (gated(page.url()) && !/sign in|log in|not authori[sz]ed|forbidden|404|not found/i.test(shown)) problems.push(`${where()}: a page behind sign-in was shown to a stranger`);
      }
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth).catch(() => 0);
      if (sideways > 1) problems.push(`${where()}: the page scrolls ${sideways}px sideways at ${page.viewportSize()?.width}x${page.viewportSize()?.height}`);
    }
    const report = [...new Set([...errors, ...problems])];
    test.info().annotations.push({ type: 'monkey', description: `steps: ${trail.join(' → ')} | writes stopped: ${blocked.length} | console noted: ${[...new Set(noted)].slice(0, 6).join(' / ')}` });
    expect(report.slice(0, 8), `FUZZ_SEED=${seed}: ${report.length} problem(s); replay with FUZZ_SEED=${seed}`).toEqual([]);
  });
}
