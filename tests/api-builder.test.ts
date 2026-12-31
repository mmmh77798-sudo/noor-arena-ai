import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/builder/route';
import { fakeRequest } from './helpers/fake-request';
import { getAllProjects, getProject } from '@/lib/agents/store';

const VALID_PROMPT = 'موقع شركة نور بكسل للخدمات الرقمية والتسويق';

beforeEach(() => {
  vi.stubEnv('AI_BASE_URL', '');
  vi.stubEnv('AI_API_KEY', '');
  vi.stubEnv('AI_MODEL', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('POST /api/builder — input validation', () => {
  it('returns 400 for malformed JSON', async () => {
    const res = await POST(fakeRequest({ body: '{not valid json' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('JSON');
  });

  it('returns 400 for a short prompt', async () => {
    const res = await POST(fakeRequest({ body: { prompt: 'قصير' } }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when prompt is not a string', async () => {
    const res = await POST(fakeRequest({ body: { prompt: 42 } }));
    expect(res.status).toBe(400);
  });

  it('returns 400 for prompts over 4000 characters', async () => {
    const res = await POST(fakeRequest({ body: { prompt: 'a'.repeat(4001) } }));
    expect(res.status).toBe(400);
  });

  it('returns 413 when the body is too large', async () => {
    const res = await POST(
      fakeRequest({ body: { prompt: VALID_PROMPT }, contentLength: 10_000_000 })
    );
    expect(res.status).toBe(413);
  });
});

describe('POST /api/builder — local mode (no AI provider configured)', () => {
  it('creates and persists a local plan', async () => {
    const res = await POST(fakeRequest({ body: { prompt: VALID_PROMPT } }));
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.mode).toBe('local-plan');
    expect(body.project.tasks).toHaveLength(5);
    expect(body.plan.length).toBeGreaterThan(0);

    const stored = getProject(body.project.id);
    expect(stored?.objective).toBe(VALID_PROMPT);
  });
});

describe('POST /api/builder — AI provider mode', () => {
  beforeEach(() => {
    vi.stubEnv('AI_BASE_URL', 'https://mock-ai.example.com/v1/');
    vi.stubEnv('AI_API_KEY', 'test-key-not-real');
    vi.stubEnv('AI_MODEL', 'test-model');
  });

  it('returns the provider output when the provider works', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'خطة المزود التجريبية' } }]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await POST(fakeRequest({ body: { prompt: VALID_PROMPT } }));
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.mode).toBe('ai-plan');
    expect(body.result).toBe('خطة المزود التجريبية');
    expect(body.project.tasks).toHaveLength(5);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://mock-ai.example.com/v1/chat/completions');
    expect((init as RequestInit).headers).toMatchObject({
      Authorization: 'Bearer test-key-not-real'
    });
  });

  it('returns 502 with a safe message when the provider is unreachable', async () => {
    const before = getAllProjects().length;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('fetch failed'))
    );

    const res = await POST(fakeRequest({ body: { prompt: VALID_PROMPT } }));
    expect(res.status).toBe(502);

    const body = await res.json();
    expect(body.error).toBe(
      'تعذر الاتصال بمزوّد الذكاء الاصطناعي. حاول مرة أخرى لاحقاً.'
    );
    expect(JSON.stringify(body)).not.toContain('fetch failed');

    // nothing must be persisted when the provider call fails
    expect(getAllProjects().length).toBe(before);
  });

  it('returns 502 when the provider responds with an HTTP error', async () => {
    const before = getAllProjects().length;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('upstream exploded with secret internals', {
          status: 500
        })
      )
    );

    const res = await POST(fakeRequest({ body: { prompt: VALID_PROMPT } }));
    expect(res.status).toBe(502);

    const body = await res.json();
    expect(body.error).toBe(
      'تعذر الاتصال بمزوّد الذكاء الاصطناعي. حاول مرة أخرى لاحقاً.'
    );
    expect(JSON.stringify(body)).not.toContain('secret internals');
    expect(getAllProjects().length).toBe(before);
  });

  it('returns 502 when the provider returns a malformed payload', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('this is not json', {
          status: 200,
          headers: { 'Content-Type': 'text/plain' }
        })
      )
    );

    const res = await POST(fakeRequest({ body: { prompt: VALID_PROMPT } }));
    expect(res.status).toBe(502);
  });

  it('returns 502 when the provider payload has no message content', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ choices: [{}] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
      )
    );

    const res = await POST(fakeRequest({ body: { prompt: VALID_PROMPT } }));
    expect(res.status).toBe(502);
  });
});
