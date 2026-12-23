import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const { prompt } = await req.json();
    if (typeof prompt !== 'string' || prompt.trim().length < 8) return NextResponse.json({ error: 'اكتب وصفاً أوضح للمشروع.' }, { status: 400 });
    if (prompt.length > 4000) return NextResponse.json({ error: 'الوصف طويل جداً.' }, { status: 400 });
    const baseUrl = process.env.AI_BASE_URL;
    const apiKey = process.env.AI_API_KEY;
    const model = process.env.AI_MODEL;
    if (!baseUrl || !apiKey || !model) {
      return NextResponse.json({
        mode: 'local-plan',
        plan: [
          'تحليل هدف المشروع والجمهور المستهدف.',
          'تحديد الصفحات والمكونات المطلوبة.',
          'اختيار بنية تقنية مناسبة ومتطلبات البيانات.',
          'إنشاء قائمة ملفات أولية ومهام التطوير.',
          'مراجعة الأمان وإمكانية الوصول والاستجابة للشاشات.'
        ],
        note: 'هذه خطة أولية محلية. أضف إعدادات مزود متوافق مع OpenAI لتفعيل التحليل بواسطة نموذج لغوي.'
      });
    }
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST', headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, temperature: 0.2, messages: [
        { role: 'system', content: 'أنت مهندس برمجيات ومحلل منتجات. أجب بالعربية بخطة منظمة وقابلة للتنفيذ. لا تدّع تنفيذ أي شيء. اذكر الصفحات، المكونات، البيانات، المخاطر، ومعايير القبول.' },
        { role: 'user', content: prompt }
      ] })
    });
    if (!response.ok) return NextResponse.json({ error: `فشل مزود الذكاء الاصطناعي (${response.status}).` }, { status: 502 });
    const data = await response.json();
    return NextResponse.json({ mode: 'ai-plan', result: data.choices?.[0]?.message?.content ?? 'لم يصل رد صالح.' });
  } catch { return NextResponse.json({ error: 'تعذر تحليل الطلب.' }, { status: 500 }); }
}
