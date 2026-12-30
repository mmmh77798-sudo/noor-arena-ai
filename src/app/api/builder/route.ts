import { NextRequest, NextResponse } from 'next/server';
import { createProjectPlan } from '@/lib/agents/orchestrator';
import { saveProject } from '@/lib/agents/store';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const prompt = body.prompt;

    if (typeof prompt !== 'string' || prompt.trim().length < 8) {
      return NextResponse.json(
        { error: 'اكتب وصفاً أوضح للمشروع.' },
        { status: 400 }
      );
    }

    if (prompt.length > 4000) {
      return NextResponse.json(
        { error: 'الوصف طويل جداً.' },
        { status: 400 }
      );
    }

    const projectPlan = createProjectPlan(prompt);
    const project = saveProject(projectPlan);

    const baseUrl = process.env.AI_BASE_URL;
    const apiKey = process.env.AI_API_KEY;
    const model = process.env.AI_MODEL;

    if (!baseUrl || !apiKey || !model) {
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

    const response = await fetch(
      `${baseUrl.replace(/\/$/, '')}/chat/completions`,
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
              content: 'أنت مهندس برمجيات ومحلل منتجات. أجب بالعربية بخطة منظمة وقابلة للتنفيذ. لا تدّع تنفيذ أي شيء. اذكر الصفحات والمكونات والبيانات والمخاطر ومعايير القبول.'
            },
            {
              role: 'user',
              content: prompt
            }
          ]
        }),
        signal: AbortSignal.timeout(30000)
      }
    );

    if (!response.ok) {
      return NextResponse.json(
        { error: `فشل مزود الذكاء الاصطناعي (${response.status}).` },
        { status: 502 }
      );
    }

    const data = await response.json();

    return NextResponse.json({
      mode: 'ai-plan',
      project,
      result: data.choices?.[0]?.message?.content ?? 'لم يصل رد صالح.'
    });

  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'تعذر تحليل الطلب.';

    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}
