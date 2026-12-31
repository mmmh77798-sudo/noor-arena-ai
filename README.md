# NOOR ARENA AI — v0.8.0

مشروع Next.js (App Router) بواجهة عربية RTL: يتضمن واجهة **NOOR AI BUILDER** لتلقي وصف المشروع وإنتاج خطة، ومحرك الوكلاء (NOOR AGENT SYSTEM): مدير رئيسي + ناشر مهام + آلة حالة مع موافقات، ومساحة عمل لعرض/قراءة/حفظ ملفات محددة داخل `workspace/`.

**المصدر الوحيد لرقم الإصدار:** `package.json` (`version`). تعرض الواجهة ومحتوى البناء هذا الرقم تلقائياً — لا تُغيّر رقم الإصدار يدوياً في أي ملف آخر.

## التشغيل المحلي

```bash
npm install
cp .env.example .env.local   # ثم عبّئ القيم عند الحاجة
npm run dev
```

افتح `http://localhost:3000`.

## البناء والتشغيل في الإنتاج

```bash
npm run build
npm start
```

## فحص الجودة والأتمتة

```bash
npm run typecheck   # فحص الأنواع TypeScript (tsc --noEmit)
npm run lint        # ESLint (next/core-web-vitals)
npm test            # الاختبارات الآلية (Vitest) — لا تحتاج أي مفاتيح API
npm run verify      # typecheck + lint + test + build
```

CI على GitHub Actions: `.github/workflows/ci.yml` ينفّذ `npm ci` ثم الخطوات الأربع السابقة على كل push وكل Pull Request إلى `main` و`develop`.

## تفعيل مزوّد الذكاء الاصطناعي

أضف `AI_BASE_URL` و`AI_API_KEY` و`AI_MODEL` في `.env.local`. يدعم المسار واجهة متوافقة مع OpenAI Chat Completions (`POST /chat/completions`)، ويُرسل المفتاح في ترويسة `Authorization: Bearer` من الخادم فقط — لا يصل أبداً إلى حزمة المتصفح.

- دون ضبط المزوّد: الوضع `local-plan` (خطة محلية عامة).
- مع ضبط المزوّد: الوضع `ai-plan` (نص المزوّد).
- عند انقطاع المزوّد أو رد غير صالح: `HTTP 502` برسالة آمنة بالعربية، **ولا يُحفظ أي مشروع** (لا توجد مشاريع يتيمة).

## محرك الذكاء الاصطناعي (`src/lib/ai/`)

طبقة مركزية واحدة لكل الاتصال بمزوّدي الذكاء (متوافقة مع OpenAI Chat Completions: OpenAI، Azure OpenAI، Groq، Ollama…):

- `provider.ts` — `chatCompletion()` + `getAiProvider()` (موضع التوسعة لمزوّدين مستقبليين).
- `config.ts` — قراءة/تحقق البيئة: `AI_TIMEOUT_MS`، `AI_MAX_INPUT_CHARS`، `AI_MAX_OUTPUT_CHARS` (الاقتراحات الافتراضية: 30000/12000/16000).
- `errors.ts` — أخطاء مطبوعة برسائل عربية آمنة؛ تفاصيل المزوّد للسجلات فقط.
- `types.ts` — العقود والواجهة `AiProvider`.

قواعد: خادمي فقط · المفتاح يُرسَل كترويسة `Authorization: Bearer` من الخادم فقط ولا يصل للمتصفح · تسجيل بلا محتوى الرسائل ولا أسرار · الرد يُتحقق منه قبل استهلاكه · لا تنفيذ لأوامر من المزوّد.

التوثيق الكامل: `docs/ai-provider-engine.md`.

## مساحة العمل

المسارات `/api/workspace` معطلة افتراضياً. لتجربتها محلياً فقط، أضف `WORKSPACE_ENABLED=true` إلى `.env.local` ثم أعد تشغيل الخادم. **لا تنشرها على الإنترنت** قبل إضافة تسجيل دخول ومصادقة وصلاحيات لكل مستخدم وحدود تخزين وسجل تدقيق.

الحماية المطبّقة: منع تجاوز المسار (`..`)، منع المسارات المطلقة، قائمة امتدادات بيضاء (html, css, js, jsx, ts, tsx, json, md, txt, svg)، حد 200,000 حرف للملف، وحد 300,000 بايت للطلب.

## البنية

```
src/
├── app/
│   ├── page.tsx              # لوحة الوكلاء + مساحة العمل (واجهة v0.8.0)
│   ├── layout.tsx            # <html lang="ar" dir="rtl">
│   └── api/
│       ├── builder/route.ts  # إنشاء خطة (local/ai) + حفظها
│       ├── projects/route.ts # قراءة المشاريع
│       ├── tasks/route.ts    # الموافقات وتحديث حالات المهام
│       └── workspace/route.ts# قراءة/كتابة ملفات مساحة العمل
├── lib/
│   ├── agents/               # types, registry, orchestrator, task-engine, store
│   ├── api-utils.ts          # حدود الحجم + ردود أخطاء آمنة مشتركة
│   └── workspace.ts          # حماية المسارات (safeWorkspacePath) وسرد الملفات
tests/                        # 8 ملفات، 66 اختباراً آلياً (Vitest)
```

## فروع Git والتطوير

- `main` — الإصدارات المعتمدة فقط.
- `develop` — فرع التكامل للتطوير الجاري.
- لكل مهمة: فرع مستقل `feat/…` ثم Pull Request إلى `develop`.

## حدود النسخة

- التخطيط عبر نموذج AI اختياري؛ دون إعداد API يعرض النظام خطة محلية عامة (5 مهام ثابتة).
- **لا توجد مصادقة ولا قاعدة بيانات موصولة**: المخزن `src/lib/agents/store.ts` في ذاكرة العملية ويُفقد عند إعادة التشغيل.
- لا يوجد تنفيذ آلي للمهام: لوحة الإدارة تدير الحالات والنتائج يدوياً.
- لا توجد مصادقة ولا صلاحيات لكل مستخدم بعد، ولا حدود تكلفة.
- انظر `CHANGELOG.md` للسجل الكامل و`PROJECT-PLAN.md` للخارطة.
