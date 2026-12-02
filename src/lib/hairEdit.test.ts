import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The direct provider's SDK, stubbed: one model whose answer each test sets.
const generateContent = vi.fn();
vi.mock('@google/generative-ai', () => ({
  HarmCategory: { HARM_CATEGORY_HARASSMENT: 'h', HARM_CATEGORY_HATE_SPEECH: 'hs', HARM_CATEGORY_SEXUALLY_EXPLICIT: 's', HARM_CATEGORY_DANGEROUS_CONTENT: 'd' },
  HarmBlockThreshold: { BLOCK_ONLY_HIGH: 'high' },
  GoogleGenerativeAI: vi.fn(function GoogleGenerativeAI() { return { getGenerativeModel: vi.fn(() => ({ generateContent })) }; }),
}));

import { SAFETY_BLOCKED_ERROR, generateHairEdit, imageEditProvider, type ImagePart } from './hairEdit';

const SOURCE: ImagePart = { inlineData: { mimeType: 'image/jpeg', data: 'U09VUkNF' } };
const REFERENCE: ImagePart = { inlineData: { mimeType: 'image/jpeg', data: 'UkVGRVJFTkNF' } };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const REPORT = '{"styleName":"Low fade","zones":{"top":"same","sides":"shorter","back":"shorter"},"approx":{"top":"","sides":"skin to one inch","back":""},"colorChanged":false}';
const HOSTED_URL = 'https://fal.run/fal-ai/gemini-3.1-flash-image-preview/edit';
const KEY = 'test-key-123:secret';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const hostedOk = (extra: Record<string, unknown> = {}) => json({ images: [{ url: `data:image/png;base64,${PNG}`, content_type: 'image/png', file_name: 'out.png' }], description: REPORT, ...extra });
const edit = (over: Partial<Parameters<typeof generateHairEdit>[0]> = {}) => generateHairEdit({ source: SOURCE, reference: null, prompt: 'a low fade', currentProfile: null, ...over });

let fetchMock: ReturnType<typeof vi.fn>;
/** What the hosted endpoint was sent in call `n`. */
const sent = (n = 0) => {
  const [url, init] = fetchMock.mock.calls[n] as [string, RequestInit];
  return { url, init, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) as Record<string, unknown> };
};

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  generateContent.mockReset();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('imageEditProvider', () => {
  it('is the direct API unless IMAGE_EDIT_PROVIDER says hosted', () => {
    vi.stubEnv('IMAGE_EDIT_PROVIDER', '');
    expect(imageEditProvider()).toBe('direct');
    vi.stubEnv('IMAGE_EDIT_PROVIDER', 'hosted');
    expect(imageEditProvider()).toBe('hosted');
    vi.stubEnv('IMAGE_EDIT_PROVIDER', '  Hosted ');
    expect(imageEditProvider()).toBe('hosted');
    vi.stubEnv('IMAGE_EDIT_PROVIDER', 'something-else');
    expect(imageEditProvider()).toBe('direct');
  });
});

describe('generateHairEdit, direct (the default)', () => {
  beforeEach(() => { vi.stubEnv('IMAGE_EDIT_PROVIDER', ''); });

  it('asks the model through its own SDK, each photo under its label, and never calls the hosted endpoint', async () => {
    generateContent.mockResolvedValue({ response: { candidates: [{ finishReason: 'STOP', content: { parts: [{ inlineData: { data: PNG, mimeType: 'image/png' } }, { text: REPORT }] } }] } });
    const result = await edit({ reference: REFERENCE });
    expect(result).toMatchObject({ ok: true, base64: PNG, mimeType: 'image/png', editReport: { styleName: 'Low fade' } });
    expect(fetchMock).not.toHaveBeenCalled();
    const parts = generateContent.mock.calls[0][0] as unknown[];
    expect(parts[0]).toMatch(/^SOURCE PHOTO/);
    expect(parts[1]).toBe(SOURCE);
    expect(parts[2]).toMatch(/^HAIRCUT REFERENCE/);
    expect(parts[3]).toBe(REFERENCE);
    expect(parts[4]).toContain('a low fade');
  });

  it('answers a safety block with the refusal written for users', async () => {
    generateContent.mockResolvedValue({ response: { candidates: [{ finishReason: 'SAFETY', safetyRatings: [] }] } });
    expect(await edit()).toEqual({ ok: false, status: 422, error: SAFETY_BLOCKED_ERROR });
  });
});

describe('generateHairEdit, hosted (IMAGE_EDIT_PROVIDER=hosted)', () => {
  beforeEach(() => {
    vi.stubEnv('IMAGE_EDIT_PROVIDER', 'hosted');
    vi.stubEnv('FAL_KEY', KEY);
  });

  it('posts the photo and the prompt to the hosted endpoint with the key, asking for one inline picture and for nothing to be kept', async () => {
    fetchMock.mockResolvedValue(hostedOk());
    const result = await edit();
    expect(result).toMatchObject({ ok: true, base64: PNG, mimeType: 'image/png' });
    expect(generateContent).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const { url, init, headers, body } = sent();
    expect(url).toBe(HOSTED_URL);
    expect(init.method).toBe('POST');
    expect(headers.Authorization).toBe(`Key ${KEY}`);
    expect(headers['X-Fal-Store-IO']).toBe('0'); // the request is not kept in the service's history
    expect(body.sync_mode).toBe(true); // nor is the picture: it comes back inline
    expect(body.num_images).toBe(1);
    expect(body.output_format).toBe('png');
    expect(body.safety_tolerance).toBe('5');
    expect(body.image_urls).toEqual(['data:image/jpeg;base64,U09VUkNF']);
  });

  it('sends the same prompt the direct call does, with a line first saying which photo is which', async () => {
    fetchMock.mockResolvedValue(hostedOk());
    await edit({ prompt: 'a low\u0000 fade,\n  tidy' });
    const prompt = sent().body.prompt as string;
    expect(prompt.startsWith('The attached image is the SOURCE PHOTO')).toBe(true);
    expect(prompt).toContain('<<<REQUEST\na low fade, tidy\nREQUEST>>>'); // (control characters and runs of space scrubbed)
    expect(prompt).toContain('EDIT REPORT — required');
    expect(prompt).toContain('None attached.');
  });

  it('with a haircut reference, sends both photos in order (the source first) and names them 1 and 2', async () => {
    fetchMock.mockResolvedValue(hostedOk());
    await edit({ reference: REFERENCE });
    const { body } = sent();
    expect(body.image_urls).toEqual(['data:image/jpeg;base64,U09VUkNF', 'data:image/jpeg;base64,UkVGRVJFTkNF']);
    const prompt = body.prompt as string;
    expect(prompt).toMatch(/^IMAGE 1 is the SOURCE PHOTO[^\n]*\nIMAGE 2 is the HAIRCUT REFERENCE/);
    expect(prompt).toContain('A second image is attached after the source photo.');
  });

  it('reads the edit report from the text that comes back with the picture, and does without it if there is none', async () => {
    fetchMock.mockResolvedValueOnce(hostedOk());
    const withReport = await edit();
    expect(withReport).toMatchObject({ ok: true, editReport: { styleName: 'Low fade', zones: { top: 'same', sides: 'shorter', back: 'shorter' }, colorChanged: false } });
    fetchMock.mockResolvedValueOnce(hostedOk({ description: '' }));
    expect(await edit()).toMatchObject({ ok: true, base64: PNG, editReport: null });
    fetchMock.mockResolvedValueOnce(json({ images: [{ url: `data:image/png;base64,${PNG}` }] }));
    expect(await edit()).toMatchObject({ ok: true, base64: PNG, editReport: null });
  });

  it('if a link comes back instead of an inline picture, fetches the picture from it', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ images: [{ url: 'https://cdn.example/out.webp' }], description: REPORT }))
      .mockResolvedValueOnce(new Response(Buffer.from(PNG, 'base64'), { status: 200, headers: { 'content-type': 'image/webp' } }));
    expect(await edit()).toMatchObject({ ok: true, base64: PNG, mimeType: 'image/webp' });
    expect(fetchMock.mock.calls[1][0]).toBe('https://cdn.example/out.webp');
  });

  it('answers a content refusal (422, content_policy_violation) with the refusal written for users', async () => {
    fetchMock.mockResolvedValue(json({ detail: [{ loc: ['body', 'prompt'], msg: 'refused', type: 'content_policy_violation', categories: ['sexual'] }] }, 422));
    expect(await edit()).toEqual({ ok: false, status: 422, error: SAFETY_BLOCKED_ERROR });
  });

  it('any other failure is a plain generation failure: a bad request, a fault at the service, no picture, a picture that cannot be fetched', async () => {
    const failed = { ok: false, status: 500, error: 'Image generation failed' };
    fetchMock.mockResolvedValueOnce(json({ detail: [{ loc: ['body', 'image_urls'], msg: 'bad', type: 'value_error' }] }, 422));
    expect(await edit()).toEqual(failed);
    fetchMock.mockResolvedValueOnce(json({ detail: [{ type: 'downstream_service_error' }] }, 500));
    expect(await edit()).toEqual(failed);
    fetchMock.mockResolvedValueOnce(json({ detail: 'Forbidden' }, 403));
    expect(await edit()).toEqual(failed);
    fetchMock.mockResolvedValueOnce(json({ images: [], description: '' }));
    expect(await edit()).toEqual(failed);
    fetchMock.mockResolvedValueOnce(json({ images: [{ url: 'https://cdn.example/gone.png' }] })).mockResolvedValueOnce(new Response('', { status: 404 }));
    expect(await edit()).toEqual(failed);
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    expect(await edit()).toEqual(failed);
  });

  it('with no key it fails without calling anything', async () => {
    vi.stubEnv('FAL_KEY', '');
    expect(await edit()).toEqual({ ok: false, status: 500, error: 'Image generation failed' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('when the account is busy (429) it waits two seconds and asks again, the same request', async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(json({ detail: [{ type: 'concurrent_requests_limit' }] }, 429))
      .mockResolvedValueOnce(json({ detail: [{ type: 'concurrent_requests_limit' }] }, 429))
      .mockResolvedValueOnce(hostedOk());
    const pending = edit();
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await pending).toMatchObject({ ok: true, base64: PNG });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sent(2).init.body).toBe(sent(0).init.body);
  });

  it('gives up on a busy account after eight tries', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(async () => json({ detail: [{ type: 'concurrent_requests_limit' }] }, 429));
    const pending = edit();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await pending).toEqual({ ok: false, status: 500, error: 'Image generation failed' });
    expect(fetchMock).toHaveBeenCalledTimes(8);
  });

  it('bounds the call by the time it is given', async () => {
    fetchMock.mockResolvedValue(hostedOk());
    await edit({ timeoutMs: 60_000 });
    expect(sent().init.signal).toBeInstanceOf(AbortSignal);
    fetchMock.mockClear();
    await edit();
    expect(sent().init.signal).toBeUndefined();
  });

  it('logs neither the key nor the photos, whether it works or fails', async () => {
    fetchMock.mockResolvedValueOnce(hostedOk()).mockResolvedValueOnce(json({ detail: [{ type: 'downstream_service_error', input: 'data:image/jpeg;base64,U09VUkNF' }] }, 500));
    await edit({ reference: REFERENCE });
    await edit({ reference: REFERENCE });
    const logged = [console.log, console.warn, console.error].flatMap((fn) => (fn as unknown as ReturnType<typeof vi.fn>).mock.calls).flat().map(String).join('\n');
    expect(logged).toContain('hosted image model answered 500 (downstream_service_error)'); // what went wrong, by its type
    expect(logged).not.toContain(KEY);
    expect(logged).not.toContain(PNG);
    expect(logged).not.toContain('UkVGRVJFTkNF');
    expect(logged).not.toContain('U09VUkNF');
  });
});
