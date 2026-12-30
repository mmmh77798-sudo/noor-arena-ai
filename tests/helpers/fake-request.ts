import type { NextRequest } from 'next/server';

/**
 * Build a minimal request object with the exact surface our route handlers
 * actually use: req.headers, req.json(), req.nextUrl.
 * Passing a string body reproduces real JSON parsing (including SyntaxError
 * for malformed payloads) without any network or Next.js internals.
 */
export function fakeRequest(options: {
  url?: string;
  body?: string | object | undefined;
  contentLength?: number;
}): NextRequest {
  const url = new URL(options.url ?? 'http://localhost/api');
  const raw =
    options.body === undefined
      ? undefined
      : typeof options.body === 'string'
        ? options.body
        : JSON.stringify(options.body);

  const headers = new Headers();
  headers.set(
    'content-length',
    String(
      options.contentLength ?? (raw === undefined ? 0 : Buffer.byteLength(raw))
    )
  );

  const req = {
    url: url.toString(),
    headers,
    nextUrl: url,
    json: async () => {
      if (raw === undefined) {
        throw new SyntaxError('Unexpected end of JSON input');
      }
      return JSON.parse(raw);
    }
  };

  return req as unknown as NextRequest;
}
