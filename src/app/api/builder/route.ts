import { NextRequest, NextResponse } from 'next/server';
import { createProjectPlan } from '@/lib/agents/orchestrator';
import { saveProject } from '@/lib/agents/store';
import {
  aiProviderErrorResponse,
  internalErrorResponse,
  invalidJsonResponse,
  isBodyTooLarge,
  payloadTooLargeResponse
} from '@/lib/api-utils';

export const runtime = 'nodejs';

// Prompts are capped at 4,000 characters, so the raw body limit is generous.
const MAX_BODY_BYTES = 32_768;

export async function POST(req: NextRequest) {
  if (isBodyTooLarge(req, MAX_BODY_BYTES)) {
    return payloadTooLargeResponse();
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return invalidJsonResponse();
  }

  const prompt =
    typeof body === 'object' && body !== null
      ? (body as Record<string, unknown>).prompt
      : undefined;

  if (typeof prompt !== 'string' || prompt.trim().length < 8) {
    return NextResponse.json(
      { error: 'اكتب وصفاً أوضح للمشروع.' },
      { status: 400 }
    );
  }

  const objective = prompt.trim();

  if (objective.length > 4000) {
    return NextResponse.json(
      { error: 'الوصف طويل جداً.' },
      { status: 400 }
    );
  }

  let projectPlan;
  try {
    projectPlan = createProjectPlan(objective);
  } catch (error) {
    return internalErrorResponse('builder:createPlan', error);
  }

  const baseUrl = process.env.AI_BASE_URL;
  const apiKey = process.env.AI_API_KEY;
  const model = process.env.AI_MODEL;

  // Local mode: no AI provider configured — plan locally and persist.
  if (!baseUrl || !apiKey || !model) {
    const project = saveProject(projectPlan);

    return NextResponse.json({
      mode: 'local-plan',
      project,
      plan: [
        'تحليل هدف المشروع والجمهور المستهدف.',
        'تحديد الصفحات والمكونات المطلوبة.',
        'اختيار البنية التقنية المناسبة.',
        'إعداد ملفات المشروع ومهام التطوير.',
        'مراجعة الأمان والجودة.'
      ],
      note: 'تم حفظ المشروع ومهامه في المخزن المؤقت. التنفيذ الفعلي لم يبدأ.'
    });
  }

  // AI mode: call the provider first and persist only on success,
  // so a failed request never leaves an orphan project behind.
  let response: Response;
  try {
    response = await fetch(
      `${baseUrl.replace(/\/+$/, '')}/chat/completions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            {
              role: 'system',
              content:
                'أنت مهندس برمجيات ومحلل منتجات. أجب بالعربية بخطة منظمة وقابلة للتنفيذ. لا تدّع تنفيذ أي شيء. اذكر الصفحات والمكونات والبيانات والمخاطر ومعايير القبول.'
            },
            { role: 'user', content: objective }
          ]
        }),
        signal: AbortSignal.timeout(30000)
      }
    );
  } catch (error) {
    return aiProviderErrorResponse(error);
  }

  if (!response.ok) {
    console.error(`[builder] AI provider responded with HTTP ${response.status}`);
    return aiProviderErrorResponse();
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch (error) {
    return aiProviderErrorResponse(error);
  }

  const content =
    typeof data === 'object' &&
    data !== null &&
    Array.isArray((data as Record<string, unknown>).choices)
      ? (((data as Record<string, unknown>).choices as Record<string, unknown>[])[0]
          ?.message as Record<string, unknown> | undefined)?.content
      : undefined;

  if (typeof content !== 'string' || !content.trim()) {
    return aiProviderErrorResponse();
  }

  const project = saveProject(projectPlan);

  return NextResponse.json({
    mode: 'ai-plan',
    project,
    result: content
  });
}
