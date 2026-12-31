# Changelog — NOOR ARENA AI

كل التغييرات الجوهرية في هذا المشروع موثقة هنا. التنسيق: [Keep a Changelog](https://keepachangelog.com/ar/1.1.0/).

## [Unreleased] — 2026-12-31 · المرحلة 02-B · المهمة 1 — AI PROVIDER ENGINE

### أُضيفت
- `src/lib/ai/`: محرك مركزي للاتصال بمزوّدي الذكاء — `provider.ts` (OpenAI-compatible + واجهة `AiProvider` للتوسعة عبر `getAiProvider()`), `config.ts` (تحقق البيئة مع حدود ونطاقات آمنة), `errors.ts` (شجرة أخطاء برسائل عربية آمنة), `types.ts` (العقود).
- مهلة قابلة للضبط (`AI_TIMEOUT_MS`)، وحدان للمدخلات والمخرجات (`AI_MAX_INPUT_CHARS`, `AI_MAX_OUTPUT_CHARS` مع اقتطاع موسوم `truncated`).
- تسجيل تشغيل JSON من دون أسرار أو محتوى رسائل؛ التحقق الصارم من payload المزوّد قبل استهلاكه.
- `docs/ai-provider-engine.md`: التوثيق الكامل للمحرك وتوسيعه.
- اختبارات: 21 اختباراً للمحرك + 3 اختبارات تكامل لمسار البناء (401→502 دون حفظ مشروع، مهلة→502، حقول provider/model/truncated). الإجمالي الآن: **90/90**.

### عُدلت
- `api/builder` يعمل عبر المحرك المركزي (سلوك الرد كما هو + حقول `provider`/`model`/`truncated` إضافية).
- `.env.example`: المتغيرات الاختيارية الجديدة (معطلة بالتعليق).

## [0.8.0] — 2026-12-31 · المرحلة 02-A — Source Recovery & Baseline

### مستعادة
- الشيفرة المصدرية لمحرك الوكلاء من حزمة النشر `noor-arena-ai-deploy.zip` إلى git:
  - `src/lib/agents/types.ts`, `registry.ts`, `orchestrator.ts`, `task-engine.ts`, `store.ts`
  - `src/app/api/tasks/route.ts`, `src/app/api/projects/route.ts`
  - الواجهة المحدّثة `src/app/page.tsx` (لوحة الوكلاء v0.8.0)
  - `src/app/api/builder/route.ts` المحدّثة (اتصال المزوّد)
- الحزمة الأصلية محفوظة كنسخة أرشيفية خارج مسار البناء (`archive/noor-arena-ai-deploy-original.zip`، sha256: `009524fe…`).

### موّحدة
- رقم الإصدار أصبح له مصدر واحد: `package.json` ← يُقرأ عبر `next.config.mjs` إلى `NEXT_PUBLIC_APP_VERSION` ← تعرضه الواجهة تلقائياً. أُزيلت كل قيم v0.6.0/v0.7.0 المتعارضة.

### أُضيفت
- `src/lib/api-utils.ts`: حدود لحجم الطلبات (بناء: 32KB، مهام: 64KB، مساحة عمل: 300KB) وردود أخطاء موحدة وآمنة.
- `UserError` في `task-engine.ts`: تمييز أخطاء المستخدم الآمنة (رسائل عربية) عن الأخطاء الداخلية.
- ترويسات أمنية HTTP: `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`.
- اختبارات آلية (Vitest): 8 ملفات و66 اختباراً للوكلاء وآلة الحالة والتخزين وحماية المسار والـ API.
- CI عبر GitHub Actions (`.github/workflows/ci.yml`): تثبيت، فحص أنواع، ESLint، اختبارات، بناء.
- `.eslintrc.json` (`next/core-web-vitals`)، وسكربتات: `typecheck`, `test`, `verify`.
- فرعا `develop` و`feat/phase-02a-source-recovery`.

### أُصلحت
- **JSON التالف** في جميع المسارات يُرجع `400` برسالة آمنة بالعربية (كان يُرجع `500` مع رسالة خام).
- **انقطاع مزوّد الذكاء الاصطناعي** يُرجع `502` برسالة آمنة بالعربية، ولا يُحفظ أي مشروع يتيم (كان يُرجع `500` برسالة `fetch failed` وكان يحفظ المشروع قبل استدعاء المزوّد).
- **تسريب تفاصيل الأخطاء الداخلية**: لا تُعاد رسائل `fetch`/`ENOENT`/المسارات الداخلية إلى العميل؛ تُسجَّل على الخادم فقط.
- التحقق من المدخلات: حد أقصى لمعرّف المهمة ونتيجتها، التحقق من نوع `status`، ورفض الأجسام غير الكائنية.
- مساحة العمل: أخطاء نظام الملفات تُرجع رسائل عامة بدل رسائل `fs` الكاملة.

### معروفة (لم تُعالج في هذه المرحلة — انظر PROJECT-PLAN.md)
- لا مصادقة ولا قاعدة بيانات؛ التخزين في الذاكرة ويُفقد عند إعادة التشغيل.
- الخطة 5 مهام ثابتة لا تتغير بحسب الوصف؛ لا تنفيذ آلي للمهام.
- لا صلاحيات لكل مستخدم ولا حدود تكلفة.

## [0.7.0] — Agent engine
- أنواع وسجل الوكلاء الستة، Orchestrator، Task Engine مع بوابة موافقة، مساري `/api/tasks` و`/api/projects`، لوحة الوكلاء في الواجهة. (كانت موجودة في حزمة النشر فقط، واستُعيدت في 0.8.0.)

## [0.6.0] — Builder foundation
- الواجهة العربية (RTL)، مسار `/api/builder` (محلي + اختياري مع مزوّد OpenAI-compatible)، مساحة عمل محمية بامتدادات بيضاء ومعطلة افتراضياً.
