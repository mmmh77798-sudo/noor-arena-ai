# NOOR AI PROVIDER ENGINE — `src/lib/ai/`

الطبقة المركزية الوحيدة للاتصال بمزوّدي الذكاء الاصطناعي. جميع الوكلاء/المسارات تستدعيها ولا تُعيد تنفيذ منطق الاتصال أبداً.

> ⚠️ **الموديول خادمي فقط** (Server-only). لا تستورده من مكوّنات العميل — مفتاح الـ API يجب ألا يغادر الخادم أبداً.

## البنية

```
src/lib/ai/
├── types.ts     # ChatMessage, ChatCompletionRequest/Result, واجهة AiProvider (موضع التوسعة)
├── config.ts    # قراءة والتحقق من متغيرات البيئة (isAiConfigured / loadAiConfig / providerHost)
├── errors.ts    # شجرة الأخطاء المطبوعَة (AiError وأشقاؤه) — لكل خطأ userMessage عربية آمنة
└── provider.ts  # OpenAiCompatibleProvider + getAiProvider() + chatCompletion()
```

## واجهة الاستدعاء

```ts
import { chatCompletion } from '@/lib/ai/provider';

const result = await chatCompletion({
  temperature: 0.2,
  messages: [
    { role: 'system', content: 'أنت مهندس برمجيات…' },
    { role: 'user', content: objective }
  ]
});
// result: { content, provider, model, truncated, durationMs }
```

تحويل الأخطاء (مثال من `api/builder`):

```ts
import { AiError } from '@/lib/ai/errors';
try {
  const completion = await chatCompletion({ messages });
  // …
} catch (error) {
  if (error instanceof AiError) {
    return Response.json({ error: error.userMessage }, { status: 502 });
  }
  // خطأ غير متوقع: 500 عامة + تسجيل تفصيلي على الخادم فقط
}
```

## متغيرات البيئة

| المتغير | مطلوب | الافتراضي | النطاق المطبَّق |
|---|---|---|---|
| `AI_BASE_URL` | نعم* | — | رابط http(s)؛ يتم نزع الشرطة الأخيرة (http مسموح لعناوين LLM محلية مثل Ollama) |
| `AI_API_KEY` | نعم* | — | يُرسل فقط كترويسة `Authorization: Bearer` من الخادم |
| `AI_MODEL` | نعم* | — | يُمرر كما هو للمزوّد |
| `AI_TIMEOUT_MS` | لا | `30000` | 1,000 – 120,000 (تُقتطع للقيم الخارجة عن النطاق) |
| `AI_MAX_INPUT_CHARS` | لا | `12000` | 1 – 200,000 (مجموع أطوال الرسائل) |
| `AI_MAX_OUTPUT_CHARS` | لا | `16000` | 1 – 200,000 (الأطول → اقتطاع مع `truncated: true`) |

*إذا غاب أي واحد من الثلاثة المطلوبة، تُعتبر الخدمة «غير مضبوطة» (`isAiConfigured()` = false) والحالة الطبيعية هي الرجوع إلى الخطة المحلية دون استدعاء المزوّد.

**أبداً لا تضع المفتاح في متغيرات `NEXT_PUBLIC_*` أو في أي ملف ثابت أو في رابط.**

## تصنيف الأخطاء (`errors.ts`)

كل خطأ يحمل `userMessage` عربية آمنة لا تحتوي أسراراً ولا تفاصيل داخلية:

| الصنف | متى | userMessage (بالعربية) |
|---|---|---|
| `AiConfigurationError` | المتغيرات ناقصة/الرابط غير صالح | مزوّد الذكاء الاصطناعي غير مضبوط… |
| `AiInvalidRequestError` | رسائل فارغة/أدوار غير معروفة | الرسائل المرسلة إلى المزوّد غير صالحة. |
| `AiInputTooLongError` | تجاوز `AI_MAX_INPUT_CHARS` | المدخلات تتجاوز الحد المسموح (N حرف). |
| `AiAuthenticationError` | HTTP 401/403 | فشل المصادقة مع مزوّد الذكاء الاصطناعي. تحقق من مفتاح الـ API. |
| `AiRateLimitError` | HTTP 429 | تم تجاوز حد طلبات مزوّد الذكاء الاصطناعي. حاول لاحقاً. |
| `AiTimeoutError` | `AbortSignal.timeout` انفجرت | انتهت مهلة الاتصال بمزوّد الذكاء الاصطناعي. حاول مرة أخرى لاحقاً. |
| `AiUpstreamError` | فشل شبكي أو HTTP غير 2xx | تعذر الاتصال بمزوّد الذكاء الاصطناعي. حاول مرة أخرى لاحقاً. (يحمل `status` للسجلات فقط) |
| `AiInvalidResponseError` | رد غير JSON أو بلا `choices[0].message.content` | الرد من مزوّد الذكاء الاصطناعي … |

التفاصيل الداخلية (رسالة المزوّد الأصلية، حالة الـ HTTP، السبب) تذهب إلى `cause` وإلى سجلات الخادم فقط — لا تُعاد للعميل أبداً.

## التسجيل (Logging)

أحداث JSON على سطر واحد عبر `console.info/error` بالشكل:

```json
{"scope":"ai-provider","event":"request","provider":"openai-compatible","host":"api.openai.com","model":"gpt-4o-mini","messages":2,"inputChars":195,"timeoutMs":30000}
{"scope":"ai-provider","event":"response","host":"api.openai.com","durationMs":980,"outputChars":1200,"truncated":false}
{"scope":"ai-provider","event":"auth","host":"api.openai.com","durationMs":120,"status":401}
```

لا تُسجَّل: المفتاح، ترويسات `Authorization`، محتوى الرسائل، ولا ردود المزوّد الخام.

## التحقق من مخرجات المزوّد

يُرفض الرد (بـ`AiInvalidResponseError`) إذا: ليس JSON، أو `choices` غير مصفوفة/فارغة، أو أول عنصر ليس له `message.content` نصي غير فارغ. لا تُستهلك مخرجات AI قبل تمريرها من هذه البوابة — وهذا يتسق مع الضابط «عدم الوثوق بمخرجات AI قبل التحقق منها».

## التوسعة لمزوّدين آخرين

1. أنشئ صنفاً ينفذ واجهة `AiProvider` (`types.ts`).
2. أضف الحالة في `getAiProvider()` (`provider.ts`) واختر بناءً على متغير بيئة (مثل `AI_PROVIDER`).
3. لا تغيّر أي موضع استدعاء.

المزوّدون المتوافقون حالياً كلهم يعملون عبر نفس المسار: OpenAI، Azure OpenAI، Groq، Moonshot، Ollama، vLLM، LM Studio.

## حدود وضوابط (ما لا يفعله المحرك عمداً)

- لا ينفّذ أي أوامر نظام تأتي من استجابات الذكاء الاصطناعي.
- لا يكتب/يعدّل ملفات الإنتاج — الكتابة تمر عبر `safeWorkspacePath` في مساحة العمل فقط.
- لا ينشر أي شيء؛ النشر يتطلب موافقة صريحة من المالك.
- لا يعيد محاولة تلقائية (retry) — كل استدعاء مكلف للمزوّد ويقرره المستدعي.
- لا يوجد قصّ أو ترميز للمدخلات غير النصية — النصوص فقط عبر `ChatMessage`.

## الاختبارات

`tests/ai-provider.test.ts` — 21 اختباراً تغطي: الإعداد/الغياب/الروابط الفاسدة/الحدود المقتطعة، النجاح، المصادقة 401/403، 429، 500، انتهاء المهلة، الردود غير الصالحة (JSON تالف، أشكال payload خمسة)، اقتطاع المخرجات، وعدم تسريب المفتاح في السجلات أو الأخطاء.
`tests/api-builder-ai-errors.test.ts` — تكامل المسار: 401 → 502 عربية وعدم حفظ مشروع، timeout → 502، حقول `provider/model/truncated` في رد النجاح.
