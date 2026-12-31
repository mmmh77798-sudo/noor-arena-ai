/**
 * NOOR AI PROVIDER ENGINE — typed errors.
 *
 * Every error carries `userMessage`: an Arabic, user-safe string that never
 * contains secrets, Authorization headers, stack traces or internal paths.
 * Server-side details stay in `cause` and in server logs only.
 */

export class AiError extends Error {
  /** Safe-to-display Arabic message. */
  readonly userMessage: string;

  constructor(userMessage: string, options?: { cause?: unknown }) {
    super(userMessage);
    this.name = new.target.name;
    this.userMessage = userMessage;
    if (options?.cause !== undefined) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

/** Provider settings are missing or invalid (env misconfiguration). */
export class AiConfigurationError extends AiError {}

/** Caller sent an empty or malformed request. */
export class AiInvalidRequestError extends AiError {}

/** Input exceeds the configured character budget. */
export class AiInputTooLongError extends AiError {}

/** Provider rejected authentication (HTTP 401/403). Key material is never exposed. */
export class AiAuthenticationError extends AiError {}

/** Provider rate limit hit (HTTP 429). */
export class AiRateLimitError extends AiError {}

/** Request timed out or was aborted. */
export class AiTimeoutError extends AiError {}

/** Network failure or non-2xx upstream response. */
export class AiUpstreamError extends AiError {
  /** Upstream HTTP status when known (logged server-side, never shown to users). */
  readonly status?: number;

  constructor(userMessage: string, options?: { cause?: unknown; status?: number }) {
    super(userMessage, options);
    this.status = options?.status;
  }
}

/** Provider responded 2xx but the payload could not be validated. */
export class AiInvalidResponseError extends AiError {}
