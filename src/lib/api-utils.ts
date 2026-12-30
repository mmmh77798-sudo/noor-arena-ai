import { NextResponse } from 'next/server';

/** True when a declared Content-Length exceeds the allowed limit. */
export function isBodyTooLarge(req: Request, maxBytes: number): boolean {
  const header = req.headers.get('content-length');
  if (!header) return false;
  const length = Number(header);
  return Number.isFinite(length) && length > maxBytes;
}

export function payloadTooLargeResponse() {
  return NextResponse.json(
    { error: 'حجم الطلب يتجاوز الحد المسموح.' },
    { status: 413 }
  );
}

export function invalidJsonResponse() {
  return NextResponse.json(
    { error: 'طلب غير صالح: تعذر تحليل JSON.' },
    { status: 400 }
  );
}

/** Log the real error server-side and return a safe generic message. */
export function internalErrorResponse(context: string, error: unknown) {
  console.error(`[${context}]`, error);
  return NextResponse.json(
    { error: 'حدث خطأ داخلي غير متوقع.' },
    { status: 500 }
  );
}

export function aiProviderErrorResponse(error?: unknown) {
  if (error !== undefined) {
    console.error('[builder] AI provider error:', error);
  }
  return NextResponse.json(
    {
      error:
        'تعذر الاتصال بمزوّد الذكاء الاصطناعي. حاول مرة أخرى لاحقاً.'
    },
    { status: 502 }
  );
}
