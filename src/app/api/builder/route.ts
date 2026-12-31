import { NextRequest, NextResponse } from 'next/server';
import { createProjectPlan } from '@/lib/agents/orchestrator';
import { saveProject } from '@/lib/agents/store';
import { chatCompletion } from '@/lib/ai/provider';
import { isAiConfigured } from '@/lib/ai/config';
import { AiError } from '@/lib/ai/errors';
import {
  internalErrorResponse,
  invalidJsonResponse,
  isBodyTooLarge,
  payloadTooLargeResponse
} from '@/lib/api-utils';

export const runtime = 'nodejs';

// Prompts are capped at 4,000 characters, so the raw body limit is generous.
const MAX_BODY_BYTES = 32_768;
const SYSTEM_PROMPT =
  'أنت مهندس برمجيات ومحلل منتجات. أجب بالعربية بخطة منظمة وقابلة للتنفيذ. لا تدّع تنفيذ أي شيء. اذكر الصفحات والمكونات والبيانات والمخاطر ومعايير القبول.';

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

  // Local mode: no AI provider configured — plan locally and persist.
  if (!isAiConfigured()) {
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

  // AI mode: the provider is called through the central AI engine.
  // Persist only on success — a failed request never leaves an orphan project.
  try {
    const completion = await chatCompletion({
      temperature: 0.2,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: objective }
      ]
    });

    const project = saveProject(projectPlan);

    return NextResponse.json({
      mode: 'ai-plan',
      project,
      result: completion.content,
      provider: completion.provider,
      model: completion.model,
      truncated: completion.truncated
    });
  } catch (error) {
    if (error instanceof AiError) {
      // userMessage is Arabic and safe to display; details stay server-side.
      return NextResponse.json(
        { error: error.userMessage },
        { status: 502 }
      );
    }

    return internalErrorResponse('builder:ai', error);
  }
}
