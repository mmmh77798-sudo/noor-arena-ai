/**
 * NOOR AI PROVIDER ENGINE — server-only module.
 *
 * Centralised, provider-agnostic access to AI backends for every NOOR agent.
 * - API key is read from the environment and sent only as
 *   `Authorization: Bearer` from the server — it never reaches the browser.
 * - All calls go through `AiProvider.chat()`; agents must not re-implement
 *   connection logic themselves.
 * - Logs contain host/model/durations only — never the key, the headers,
 *   or the message contents.
 *
 * SECURITY: do not import this module from client components. The API route
 * handlers are the intended call sites.
 */

import { isAiConfigured, loadAiConfig, providerHost } from './config';
import {
  AiAuthenticationError,
  AiError,
  AiInputTooLongError,
  AiInvalidRequestError,
  AiInvalidResponseError,
  AiRateLimitError,
  AiTimeoutError,
  AiUpstreamError
} from './errors';
import type {
  AiProvider,
  ChatCompletionRequest,
  ChatCompletionResult,
  ChatMessage
} from './types';

const OPENAI_COMPATIBLE_ID = 'openai-compatible';

function log(
  level: 'info' | 'error',
  event: string,
  fields: Record<string, unknown>
) {
  try {
    const line = JSON.stringify({ scope: 'ai-provider', event, ...fields });
    if (level === 'info') console.info(line);
    else console.error(line);
  } catch {
    // Logging must never crash the request.
  }
}

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'AbortError')
  );
}

function extractMessageContent(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) return null;

  const choices = (payload as Record<string, unknown>).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;

  const first = choices[0];
  if (typeof first !== 'object' || first === null) return null;

  const message = (first as Record<string, unknown>).message;
  if (typeof message !== 'object' || message === null) return null;

  const content = (message as Record<string, unknown>).content;
  if (typeof content !== 'string' || content.trim().length === 0) return null;

  return content;
}

function validateMessages(messages: unknown): ChatMessage[] {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new AiInvalidRequestError('الرسائل المرسلة إلى المزوّد غير صالحة.');
  }

  const allowed = new Set(['system', 'user', 'assistant']);

  for (const message of messages) {
    if (typeof message !== 'object' || message === null) {
      throw new AiInvalidRequestError('الرسائل المرسلة إلى المزوّد غير صالحة.');
    }
    const { role, content } = message as Record<string, unknown>;
    if (typeof role !== 'string' || !allowed.has(role)) {
      throw new AiInvalidRequestError('دور الرسالة غير مسموح.');
    }
    if (typeof content !== 'string' || content.trim().length === 0) {
      throw new AiInvalidRequestError('محتوى الرسالة فارغ.');
    }
  }

  return messages as ChatMessage[];
}

/** OpenAI Chat Completions compatible backend (OpenAI, Azure OpenAI, Ollama…). */
export class OpenAiCompatibleProvider implements AiProvider {
  readonly id = OPENAI_COMPATIBLE_ID;
  readonly displayName = 'OpenAI-compatible Chat Completions';

  isConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
    return isAiConfigured(env);
  }

  async chat(
    request: ChatCompletionRequest,
    env: NodeJS.ProcessEnv = process.env
  ): Promise<ChatCompletionResult> {
    const startedAt = Date.now();
    const config = loadAiConfig(env); // throws AiConfigurationError when misconfigured
    const host = providerHost(config.baseUrl);

    const messages = validateMessages(request.messages);
    const inputChars = messages.reduce((sum, m) => sum + m.content.length, 0);

    if (inputChars > config.maxInputChars) {
      log('error', 'input_too_long', {
        provider: this.id,
        host,
        inputChars,
        limit: config.maxInputChars
      });
      throw new AiInputTooLongError(
        `المدخلات تتجاوز الحد المسموح (${config.maxInputChars} حرف).`
      );
    }

    log('info', 'request', {
      provider: this.id,
      host,
      model: config.model,
      messages: messages.length,
      inputChars,
      timeoutMs: config.timeoutMs
    });

    let response: Response;
    try {
      response = await fetch(`${config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          model: config.model,
          temperature: request.temperature ?? 0.2,
          messages,
          ...(request.maxTokens ? { max_tokens: request.maxTokens } : {})
        }),
        signal: AbortSignal.timeout(config.timeoutMs),
        cache: 'no-store'
      });
    } catch (error) {
      const durationMs = Date.now() - startedAt;
      if (isTimeoutError(error)) {
        log('error', 'timeout', {
          provider: this.id,
          host,
          model: config.model,
          durationMs,
          timeoutMs: config.timeoutMs
        });
        throw new AiTimeoutError(
          'انتهت مهلة الاتصال بمزوّد الذكاء الاصطناعي. حاول مرة أخرى لاحقاً.',
          { cause: error }
        );
      }
      log('error', 'network', {
        provider: this.id,
        host,
        model: config.model,
        durationMs
      });
      throw new AiUpstreamError(
        'تعذر الاتصال بمزوّد الذكاء الاصطناعي. حاول مرة أخرى لاحقاً.',
        { cause: error }
      );
    }

    const durationMs = Date.now() - startedAt;

    if (response.status === 401 || response.status === 403) {
      log('error', 'auth', {
        provider: this.id,
        host,
        model: config.model,
        durationMs,
        status: response.status
      });
      throw new AiAuthenticationError(
        'فشل المصادقة مع مزوّد الذكاء الاصطناعي. تحقق من مفتاح الـ API.'
      );
    }

    if (response.status === 429) {
      log('error', 'rate_limit', {
        provider: this.id,
        host,
        model: config.model,
        durationMs
      });
      throw new AiRateLimitError(
        'تم تجاوز حد طلبات مزوّد الذكاء الاصطناعي. حاول لاحقاً.'
      );
    }

    if (!response.ok) {
      log('error', 'http_error', {
        provider: this.id,
        host,
        model: config.model,
        durationMs,
        status: response.status
      });
      throw new AiUpstreamError(
        'تعذر الاتصال بمزوّد الذكاء الاصطناعي. حاول مرة أخرى لاحقاً.',
        { status: response.status }
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (error) {
      log('error', 'invalid_json', {
        provider: this.id,
        host,
        model: config.model,
        durationMs
      });
      throw new AiInvalidResponseError(
        'رد غير صالح من مزوّد الذكاء الاصطناعي (JSON تالف).',
        { cause: error }
      );
    }

    const content = extractMessageContent(payload);
    if (content === null) {
      log('error', 'invalid_shape', {
        provider: this.id,
        host,
        model: config.model,
        durationMs
      });
      throw new AiInvalidResponseError(
        'الرد من مزوّد الذكاء الاصطناعي لا يحتوي على محتوى صالح.'
      );
    }

    let output = content;
    let truncated = false;
    if (output.length > config.maxOutputChars) {
      output = output.slice(0, config.maxOutputChars);
      truncated = true;
    }

    const finalDurationMs = Date.now() - startedAt;
    log('info', 'response', {
      provider: this.id,
      host,
      model: config.model,
      durationMs: finalDurationMs,
      outputChars: output.length,
      truncated
    });

    return {
      content: output,
      provider: this.id,
      model: config.model,
      truncated,
      durationMs: finalDurationMs
    };
  }
}

const defaultProvider = new OpenAiCompatibleProvider();

/**
 * Provider factory — the extension point for future backends.
 * When a second provider family is added, select it here based on env
 * (e.g. AI_PROVIDER) without changing any call site.
 */
export function getAiProvider(): AiProvider {
  return defaultProvider;
}

/** One-call convenience used by routes and agents. */
export async function chatCompletion(
  request: ChatCompletionRequest,
  env?: NodeJS.ProcessEnv
): Promise<ChatCompletionResult> {
  return getAiProvider().chat(request, env);
}
