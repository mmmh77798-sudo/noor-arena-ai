import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import { listWorkspace, safeWorkspacePath } from '@/lib/workspace';

export const runtime = 'nodejs';
function enabled() { return process.env.WORKSPACE_ENABLED === 'true'; }

export async function GET(req: NextRequest) {
  if (!enabled()) return NextResponse.json({ error: 'مساحة العمل غير مفعّلة. فعّلها محلياً فقط.' }, { status: 403 });
  try {
    const file = req.nextUrl.searchParams.get('file');
    if (!file) return NextResponse.json({ files: await listWorkspace() });
    const target = safeWorkspacePath(file);
    const content = await fs.readFile(target, 'utf8');
    return NextResponse.json({ file, content });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'تعذر قراءة الملف' }, { status: 400 }); }
}

export async function POST(req: NextRequest) {
  if (!enabled()) return NextResponse.json({ error: 'مساحة العمل غير مفعّلة. فعّلها محلياً فقط.' }, { status: 403 });
  try {
    const body = await req.json();
    if (typeof body.path !== 'string' || typeof body.content !== 'string') throw new Error('الحقول المطلوبة غير صحيحة');
    if (body.content.length > 200_000) throw new Error('حجم الملف يتجاوز الحد المسموح');
    const target = safeWorkspacePath(body.path);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, body.content, { encoding: 'utf8', flag: 'w' });
    return NextResponse.json({ saved: true, path: body.path });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'تعذر حفظ الملف' }, { status: 400 }); }
}
