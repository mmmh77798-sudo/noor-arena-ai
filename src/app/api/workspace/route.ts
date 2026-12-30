import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import { listWorkspace, safeWorkspacePath } from '@/lib/workspace';
import {
  invalidJsonResponse,
  isBodyTooLarge,
  payloadTooLargeResponse
} from '@/lib/api-utils';

export const runtime = 'nodejs';

const MAX_BODY_BYTES = 300_000;
const MAX_FILE_CONTENT_LENGTH = 200_000;
const SAFE_MESSAGES = new Set([
  'مسار غير صالح',
  'الوصول خارج مساحة العمل ممنوع',
  'امتداد الملف غير مسموح'
]);

function enabled() {
  return process.env.WORKSPACE_ENABLED === 'true';
}

function disabledResponse() {
  return NextResponse.json(
    { error: 'مساحة العمل غير مفعّلة. فعّلها محلياً فقط.' },
    { status: 403 }
  );
}

function knownSafe(error: unknown): string | null {
  return error instanceof Error && SAFE_MESSAGES.has(error.message)
    ? error.message
    : null;
}

export async function GET(req: NextRequest) {
  if (!enabled()) return disabledResponse();

  try {
    const file = req.nextUrl.searchParams.get('file');

    if (!file) {
      return NextResponse.json({ files: await listWorkspace() });
    }

    const target = safeWorkspacePath(file);
    const content = await fs.readFile(target, 'utf8');

    return NextResponse.json({ file, content });
  } catch (error) {
    const safe = knownSafe(error);
    if (safe) {
      return NextResponse.json({ error: safe }, { status: 400 });
    }

    console.error('[workspace:read]', error);
    return NextResponse.json(
      { error: 'تعذر قراءة الملف.' },
      { status: 400 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!enabled()) return disabledResponse();

  if (isBodyTooLarge(req, MAX_BODY_BYTES)) {
    return payloadTooLargeResponse();
  }

  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return invalidJsonResponse();
    }

    if (typeof body !== 'object' || body === null) {
      return invalidJsonResponse();
    }

    const { path: filePath, content } = body as Record<string, unknown>;

    if (typeof filePath !== 'string' || typeof content !== 'string') {
      return NextResponse.json(
        { error: 'الحقول المطلوبة غير صحيحة' },
        { status: 400 }
      );
    }

    if (content.length > MAX_FILE_CONTENT_LENGTH) {
      return NextResponse.json(
        { error: 'حجم الملف يتجاوز الحد المسموح' },
        { status: 400 }
      );
    }

    const target = safeWorkspacePath(filePath);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content, { encoding: 'utf8', flag: 'w' });

    return NextResponse.json({ saved: true, path: filePath });
  } catch (error) {
    const safe = knownSafe(error);
    if (safe) {
      return NextResponse.json({ error: safe }, { status: 400 });
    }

    console.error('[workspace:write]', error);
    return NextResponse.json(
      { error: 'تعذر حفظ الملف.' },
      { status: 400 }
    );
  }
}
