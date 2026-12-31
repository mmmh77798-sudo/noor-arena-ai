import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/builder/route';
import { fakeRequest } from './helpers/fake-request';
import { getAllProjects } from '@/lib/agents/store';

const VALID_PROMPT = 'موقع شركة نور بكسل للخدمات الرقمية والتسويق';

beforeEach(() => {
  vi.stubEnv('AI_BASE_URL', 'https://mock-ai.example.com/v1');
  vi.stubEnv('AI_API_KEY', 'test-key-not-real-1234567890');
  vi.stubEnv('AI_MODEL', 'mock-model');
  vi.stubEnv('AI_TIMEOUT_MS', '');
  vi.stubEnv('AI_MAX_INPUT_CHARS', '');
  vi.stubEnv('AI_MAX_OUTPUT_CHARS', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('POST /api/builder — AI provider failure mapping', () => {
  it('returns 502 with the Arabic auth message on HTTP 401 and saves nothing', async () => {
    const before = getAllProjects().length;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('provider secret dump', { status: 401 })
      )
    );

    const res = await POST(fakeRequest({ body: { prompt: VALID_PROMPT } }));
    expect(res.status).toBe(502);

    const body = await res.json();
    expect(body.error).toBe(
      'فشل المصادقة مع مزوّد الذكاء الاصطناعي. تحقق من مفتاح الـ API.'
    );
    expect(JSON.stringify(body)).not.toContain('provider secret dump');
    expect(JSON.stringify(body)).not.toContain('test-key-not-real');
    expect(getAllProjects().length).toBe(before);
  });

  it('returns 502 with the timeout message when the provider times out', async () => {
    const timeoutError = new Error('timed out');
    timeoutError.name = 'TimeoutError';
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(timeoutError));

    const res = await POST(fakeRequest({ body: { prompt: VALID_PROMPT } }));
    expect(res.status).toBe(502);

    const body = await res.json();
    expect(body.error).toBe(
      'انتهت مهلة الاتصال بمزوّد الذكاء الاصطناعي. حاول مرة أخرى لاحقاً.'
    );
  });

  it('exposes provider/model/truncated on success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'خطة من المزود' } }]
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          }
        )
      )
    );

    const res = await POST(fakeRequest({ body: { prompt: VALID_PROMPT } }));
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.mode).toBe('ai-plan');
    expect(body.provider).toBe('openai-compatible');
    expect(body.model).toBe('mock-model');
    expect(body.truncated).toBe(false);
    expect(body.result).toBe('خطة من المزود');
  });
});
