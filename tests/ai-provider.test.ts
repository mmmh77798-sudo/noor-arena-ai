import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chatCompletion, getAiProvider } from '@/lib/ai/provider';
import { isAiConfigured, loadAiConfig, AI_DEFAULTS } from '@/lib/ai/config';
import {
  AiAuthenticationError,
  AiConfigurationError,
  AiInputTooLongError,
  AiInvalidRequestError,
  AiInvalidResponseError,
  AiRateLimitError,
  AiTimeoutError,
  AiUpstreamError
} from '@/lib/ai/errors';

const FAKE_KEY = 'test-key-not-real-1234567890';
const VALID_MESSAGES = [
  { role: 'system' as const, content: 'أنت مساعد خبير.' },
  { role: 'user' as const, content: 'اكتب خطة لمشروع موقع شركة.' }
];

function stubProviderEnv(overrides: Record<string, string> = {}) {
  vi.stubEnv('AI_BASE_URL', 'https://mock-ai.example.com/v1/');
  vi.stubEnv('AI_API_KEY', FAKE_KEY);
  vi.stubEnv('AI_MODEL', 'mock-model');
  vi.stubEnv('AI_TIMEOUT_MS', '');
  vi.stubEnv('AI_MAX_INPUT_CHARS', '');
  vi.stubEnv('AI_MAX_OUTPUT_CHARS', '');
  for (const [key, value] of Object.entries(overrides)) {
    vi.stubEnv(key, value);
  }
}

function okResponse(content: unknown, status = 200) {
  return new Response(
    JSON.stringify({ choices: [{ message: { content } }] }),
    {
      status,
      headers: { 'Content-Type': 'application/json' }
    }
  );
}

beforeEach(() => {
  stubProviderEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('provider configuration', () => {
  it('reports unconfigured when settings are missing', () => {
    vi.stubEnv('AI_BASE_URL', '');
    vi.stubEnv('AI_API_KEY', '');
    vi.stubEnv('AI_MODEL', '');
    expect(isAiConfigured()).toBe(false);
    expect(() => loadAiConfig()).toThrowError(AiConfigurationError);
  });

  it('is configured when all required variables are set', () => {
    expect(isAiConfigured()).toBe(true);
    const config = loadAiConfig();
    expect(config.baseUrl).toBe('https://mock-ai.example.com/v1');
    expect(config.timeoutMs).toBe(AI_DEFAULTS.timeoutMs);
    expect(config.maxInputChars).toBe(AI_DEFAULTS.maxInputChars);
  });

  it('rejects a malformed AI_BASE_URL', () => {
    vi.stubEnv('AI_BASE_URL', 'not-a-url');
    expect(() => loadAiConfig()).toThrowError(AiConfigurationError);
  });

  it('allows http:// endpoints for local LLMs', () => {
    vi.stubEnv('AI_BASE_URL', 'http://localhost:11434/v1');
    expect(() => loadAiConfig()).not.toThrow();
  });

  it('clamps out-of-range numeric settings instead of trusting them', () => {
    vi.stubEnv('AI_TIMEOUT_MS', '999999999');
    vi.stubEnv('AI_MAX_INPUT_CHARS', '-5');
    vi.stubEnv('AI_MAX_OUTPUT_CHARS', 'abc');
    const config = loadAiConfig();
    expect(config.timeoutMs).toBe(120_000);
    expect(config.maxInputChars).toBe(1);
    expect(config.maxOutputChars).toBe(AI_DEFAULTS.maxOutputChars);
  });
});

describe('successful calls', () => {
  it('returns the assistant content with provider metadata', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse('خطة المزود التجريبية'));
    vi.stubGlobal('fetch', fetchMock);

    const result = await chatCompletion({ messages: VALID_MESSAGES });

    expect(result.content).toBe('خطة المزود التجريبية');
    expect(result.provider).toBe('openai-compatible');
    expect(result.model).toBe('mock-model');
    expect(result.truncated).toBe(false);
    expect(result.durationMs).toBeGreaterThanOrEqual(0);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://mock-ai.example.com/v1/chat/completions');
    expect((init as RequestInit).headers).toMatchObject({
      Authorization: `Bearer ${FAKE_KEY}`
    });
  });

  it('never places the API key in the URL or in the request body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse('ok'));
    vi.stubGlobal('fetch', fetchMock);

    await chatCompletion({ messages: VALID_MESSAGES });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).not.toContain(FAKE_KEY);
    expect(String((init as RequestInit).body)).not.toContain(FAKE_KEY);
  });

  it('truncates oversized provider output and flags it', async () => {
    vi.stubEnv('AI_MAX_OUTPUT_CHARS', '50');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(okResponse('x'.repeat(200)))
    );

    const result = await chatCompletion({ messages: VALID_MESSAGES });
    expect(result.content).toHaveLength(50);
    expect(result.truncated).toBe(true);
  });
});

describe('input limits', () => {
  it('rejects input over AI_MAX_INPUT_CHARS before calling the provider', async () => {
    vi.stubEnv('AI_MAX_INPUT_CHARS', '10');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      chatCompletion({ messages: VALID_MESSAGES })
    ).rejects.toBeInstanceOf(AiInputTooLongError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects empty message arrays', async () => {
    await expect(chatCompletion({ messages: [] })).rejects.toBeInstanceOf(
      AiInvalidRequestError
    );
  });

  it('rejects unknown roles', async () => {
    await expect(
      // @ts-expect-error intentionally invalid for the test
      chatCompletion({ messages: [{ role: 'root', content: 'x' }] })
    ).rejects.toBeInstanceOf(AiInvalidRequestError);
  });
});

describe('failure handling', () => {
  it('maps HTTP 401 to AiAuthenticationError without leaking anything', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('secret provider internals', { status: 401 }))
    );

    const error = await chatCompletion({ messages: VALID_MESSAGES }).catch(e => e);
    expect(error).toBeInstanceOf(AiAuthenticationError);
    expect(error.userMessage).toBe(
      'فشل المصادقة مع مزوّد الذكاء الاصطناعي. تحقق من مفتاح الـ API.'
    );
    expect(error.userMessage).not.toContain(FAKE_KEY);
    expect(error.userMessage).not.toContain('secret provider internals');
  });

  it('maps HTTP 403 to AiAuthenticationError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('forbidden', { status: 403 }))
    );
    await expect(
      chatCompletion({ messages: VALID_MESSAGES })
    ).rejects.toBeInstanceOf(AiAuthenticationError);
  });

  it('maps HTTP 429 to AiRateLimitError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('slow down', { status: 429 }))
    );
    const error = await chatCompletion({ messages: VALID_MESSAGES }).catch(e => e);
    expect(error).toBeInstanceOf(AiRateLimitError);
    expect(error.userMessage).toContain('حد طلبات');
  });

  it('maps HTTP 500 to AiUpstreamError with the generic 02-A message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('provider secret dump', { status: 500 })
      )
    );
    const error = await chatCompletion({ messages: VALID_MESSAGES }).catch(e => e);
    expect(error).toBeInstanceOf(AiUpstreamError);
    expect(error.userMessage).toBe(
      'تعذر الاتصال بمزوّد الذكاء الاصطناعي. حاول مرة أخرى لاحقاً.'
    );
    expect(error.userMessage).not.toContain('provider secret dump');
    expect(error.status).toBe(500);
  });

  it('maps network failures to AiUpstreamError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('fetch failed'))
    );
    await expect(
      chatCompletion({ messages: VALID_MESSAGES })
    ).rejects.toBeInstanceOf(AiUpstreamError);
  });

  it('maps timeouts to AiTimeoutError', async () => {
    const timeoutError = new Error('timed out');
    timeoutError.name = 'TimeoutError';
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(timeoutError));

    const error = await chatCompletion({ messages: VALID_MESSAGES }).catch(e => e);
    expect(error).toBeInstanceOf(AiTimeoutError);
    expect(error.userMessage).toContain('مهلة');
  });

  it('rejects non-JSON 200 responses as AiInvalidResponseError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<html>not json</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' }
        })
      )
    );
    await expect(
      chatCompletion({ messages: VALID_MESSAGES })
    ).rejects.toBeInstanceOf(AiInvalidResponseError);
  });

  it('rejects payloads without message content', async () => {
    for (const payload of [{}, { choices: [] }, { choices: [{}] }, { choices: [{ message: { content: '' } }] }, { choices: [{ message: { content: 42 } }] }]) {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify(payload), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          })
        )
      );
      await expect(
        chatCompletion({ messages: VALID_MESSAGES })
      ).rejects.toBeInstanceOf(AiInvalidResponseError);
    }
  });
});

describe('secret hygiene in logs', () => {
  it('never logs the API key — not on success, not on failure', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse('ok')));
    await chatCompletion({ messages: VALID_MESSAGES });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('nope', { status: 401 }))
    );
    await chatCompletion({ messages: VALID_MESSAGES }).catch(() => {});

    const logged = [...infoSpy.mock.calls, ...errorSpy.mock.calls]
      .flat()
      .map(String)
      .join(' ');

    expect(logged).not.toContain(FAKE_KEY);
    expect(logged).not.toContain('Authorization');
    expect(logged).not.toContain('message contents');
  });
});

describe('provider factory', () => {
  it('returns the shared provider instance', () => {
    expect(getAiProvider().id).toBe('openai-compatible');
    expect(getAiProvider().displayName).toContain('OpenAI-compatible');
  });
});
