/**
 * NOOR AI PROVIDER ENGINE — configuration from environment variables.
 *
 * Required (provider is considered "not configured" when any is missing):
 *   AI_BASE_URL  e.g. https://api.openai.com/v1  (http allowed for local LLMs)
 *   AI_API_KEY   sent only as an Authorization: Bearer header from the server
 *   AI_MODEL     e.g. gpt-4o-mini
 *
 * Optional (clamped to safe ranges):
 *   AI_TIMEOUT_MS        request timeout            (default 30000, 1000..120000)
 *   AI_MAX_INPUT_CHARS   total input budget         (default 12000, 100..200000)
 *   AI_MAX_OUTPUT_CHARS  output cap (truncate+flag) (default 16000, 100..200000)
 *
 * Never put the API key in NEXT_PUBLIC_* variables or in any client bundle.
 */

import { AiConfigurationError } from './errors';

export interface AiResolvedConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  maxInputChars: number;
  maxOutputChars: number;
}

export const AI_DEFAULTS = {
  timeoutMs: 30_000,
  maxInputChars: 12_000,
  maxOutputChars: 16_000
} as const;

function parseBoundedInt(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

export function isAiConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.AI_BASE_URL?.trim() &&
      env.AI_API_KEY?.trim() &&
      env.AI_MODEL?.trim()
  );
}

export function loadAiConfig(
  env: NodeJS.ProcessEnv = process.env
): AiResolvedConfig {
  const baseUrl = env.AI_BASE_URL?.trim();
  const apiKey = env.AI_API_KEY?.trim();
  const model = env.AI_MODEL?.trim();

  if (!baseUrl || !apiKey || !model) {
    throw new AiConfigurationError(
      'مزوّد الذكاء الاصطناعي غير مضبوط (المتغيرات المطلوبة: AI_BASE_URL, AI_API_KEY, AI_MODEL).'
    );
  }

  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new AiConfigurationError('رابط مزوّد الذكاء الاصطناعي غير صالح.');
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new AiConfigurationError(
      'رابط مزوّد الذكاء الاصطناعي يجب أن يستخدم http أو https.'
    );
  }

  return {
    baseUrl: baseUrl.replace(/\/+$/, ''),
    apiKey,
    model,
    timeoutMs: parseBoundedInt(env.AI_TIMEOUT_MS, AI_DEFAULTS.timeoutMs, 1_000, 120_000),
    maxInputChars: parseBoundedInt(env.AI_MAX_INPUT_CHARS, AI_DEFAULTS.maxInputChars, 1, 200_000),
    maxOutputChars: parseBoundedInt(env.AI_MAX_OUTPUT_CHARS, AI_DEFAULTS.maxOutputChars, 1, 200_000)
  };
}

/** Hostname only — safe for logs, never includes credentials or path. */
export function providerHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return 'unknown-host';
  }
}
