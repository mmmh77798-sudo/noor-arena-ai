/**
 * NOOR AI PROVIDER ENGINE — shared types.
 *
 * The engine is deliberately provider-agnostic: anything speaking the
 * OpenAI Chat Completions protocol (OpenAI, Azure OpenAI, Groq, Moonshot,
 * Ollama, vLLM, LM Studio…) works through the same interface. Future
 * non-OpenAI providers implement the same `AiProvider` contract.
 */

export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface ChatCompletionRequest {
  messages: ChatMessage[];
  /** Defaults to 0.2 — low temperature for planning tasks. */
  temperature?: number;
  /** Optional max_tokens pass-through (provider-dependent). */
  maxTokens?: number;
}

export interface ChatCompletionResult {
  /** Assistant text, already capped to the configured output limit. */
  content: string;
  /** Provider implementation id, e.g. "openai-compatible". */
  provider: string;
  /** Model that produced the answer (echoed from configuration). */
  model: string;
  /** True when the provider output was longer than AI_MAX_OUTPUT_CHARS and got truncated. */
  truncated: boolean;
  /** Wall-clock duration of the provider round-trip. */
  durationMs: number;
}

/** Contract every provider implementation must fulfil. */
export interface AiProvider {
  readonly id: string;
  readonly displayName: string;
  isConfigured(env?: NodeJS.ProcessEnv): boolean;
  chat(
    request: ChatCompletionRequest,
    env?: NodeJS.ProcessEnv
  ): Promise<ChatCompletionResult>;
}
