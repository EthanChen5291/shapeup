import { describe, expect, it, vi } from 'vitest';

vi.mock('@clerk/nextjs/server', () => ({ clerkMiddleware: (fn: unknown) => fn, createRouteMatcher: () => () => false }));

// The first matcher entry is a plain regex over the path (Next wraps it in ^…$).
async function pageMatcher() {
  const { config } = await import('./middleware');
  return new RegExp(`^${config.matcher[0]}$`);
}

describe('middleware matcher', () => {
  it('skips Clerk for static media: landing videos, fonts, splats', async () => {
    const m = await pageMatcher();
    for (const p of ['/landing_turntable/turntable.mp4', '/fonts/x.otf', '/subtraction-bald.splat', '/models/head.glb', '/icon.png', '/a.webp']) {
      expect(m.test(p), p).toBe(false);
    }
  });
  it('still runs on pages', async () => {
    const m = await pageMatcher();
    for (const p of ['/', '/dashboard', '/studio/abc', '/admin']) expect(m.test(p), p).toBe(true);
  });
});

describe('landing redirect', () => {
  const run = async (path: string, userId: string | null) => {
    const { NextRequest } = await import('next/server');
    const mw = (await import('./middleware')).default as unknown as (auth: () => Promise<{ userId: string | null }>, req: InstanceType<typeof NextRequest>) => Promise<Response | undefined>;
    return mw(async () => ({ userId }), new NextRequest(`https://shapeup.test${path}`));
  };

  it('sends a signed-in visitor from / straight to /dashboard, keeping the query', async () => {
    const res = await run('/?ref=abc', 'user_1');
    expect(res?.status).toBe(307);
    expect(res?.headers.get('location')).toBe('https://shapeup.test/dashboard?ref=abc');
  });

  it('lets signed-out visitors (and every other page) through', async () => {
    expect(await run('/', null)).toBeUndefined();
    expect(await run('/pricing', 'user_1')).toBeUndefined();
  });
});

describe('the dashboard is for the signed in', () => {
  const run = async (path: string, userId: string | null) => {
    const { NextRequest } = await import('next/server');
    const mw = (await import('./middleware')).default as unknown as (auth: () => Promise<{ userId: string | null }>, req: InstanceType<typeof NextRequest>) => Promise<Response | undefined>;
    return mw(async () => ({ userId }), new NextRequest(`https://shapeup.test${path}`));
  };

  it('sends a signed-out visitor who asks for it to the landing page, keeping the query', async () => {
    for (const [asked, sent] of [['/dashboard', '/'], ['/dashboard?ref=abc', '/?ref=abc'], ['/dashboard/anything', '/']]) {
      const res = await run(asked, null);
      expect(res?.status, asked).toBe(307);
      expect(res?.headers.get('location'), asked).toBe(`https://shapeup.test${sent}`);
    }
  });

  it('lets the signed in through, and is about the dashboard only', async () => {
    expect(await run('/dashboard', 'user_1')).toBeUndefined();
    expect(await run('/dashboard?ref=abc', 'user_1')).toBeUndefined();
    // (Other pages are open as before, signed in or not; a path that only begins like it is not it.)
    for (const path of ['/pricing', '/contact', '/delete-my-data', '/studio/abc', '/dashboards']) expect(await run(path, null), path).toBeUndefined();
  });

  it('with the landing\'s own redirect it cannot go round in a ring: each visitor is sent one way at most', async () => {
    for (const userId of ['user_1', null]) {
      const first = await run('/', userId), second = await run('/dashboard', userId);
      expect([first, second].filter(Boolean)).toHaveLength(1);
    }
  });
});
