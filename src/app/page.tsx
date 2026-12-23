'use client';
import { useState } from 'react';

type FileItem = { path: string; size: number };
export default function Home() {
  const [prompt, setPrompt] = useState('');
  const [plan, setPlan] = useState('');
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [selected, setSelected] = useState('');
  const [content, setContent] = useState('');
  const [notice, setNotice] = useState('');

  async function buildPlan() {
    setBusy(true); setNotice(''); setPlan('');
    try {
      const r = await fetch('/api/builder', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({prompt}) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'حدث خطأ');
      setPlan(d.result || (d.plan || []).map((x:string,i:number)=>`${i+1}. ${x}`).join('\n') + '\n\n' + (d.note || ''));
    } catch(e) { setNotice(e instanceof Error ? e.message : 'تعذر إكمال الطلب'); }
    finally { setBusy(false); }
  }
  async function loadFiles() {
    const r = await fetch('/api/workspace'); const d = await r.json();
    if (!r.ok) { setNotice(d.error); return; } setFiles(d.files || []); setNotice('تم تحديث قائمة الملفات');
  }
  async function openFile(file: string) {
    const r = await fetch(`/api/workspace?file=${encodeURIComponent(file)}`); const d = await r.json();
    if (!r.ok) { setNotice(d.error); return; } setSelected(file); setContent(d.content);
  }
  async function saveFile() {
    const r = await fetch('/api/workspace', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:selected,content})});
    const d = await r.json(); setNotice(r.ok ? 'تم حفظ الملف' : d.error);
  }
  return <main className="shell">
    <header><div className="brand-mark">N</div><div><h1>NOOR ARENA AI</h1><p>منصة الذكاء الاصطناعي وبناء المشاريع</p></div><span className="version">v0.6.0</span></header>
    <section className="hero"><span className="eyebrow">NOOR AI BUILDER</span><h2>حوّل فكرتك إلى مشروع رقمي</h2><p>اكتب وصف المشروع، وسيجهّز لك الوكيل خطة تطوير منظمة. إنشاء الملفات وتشغيلها ونشرها مراحل منفصلة وتحتاج مراجعة.</p>
      <textarea value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="مثال: أريد موقعاً لشركة خدمات تقنية، يتضمن الصفحة الرئيسية والخدمات ومعرض الأعمال ونموذج تواصل..." />
      <button onClick={buildPlan} disabled={busy || prompt.trim().length<8}>{busy?'جارٍ التحليل...':'حلّل المشروع وأنشئ الخطة'}</button>
      {notice && <p className="notice">{notice}</p>}
      {plan && <article className="result"><h3>خطة المشروع</h3><pre>{plan}</pre></article>}
    </section>
    <section className="workspace"><div className="section-title"><div><span className="eyebrow">DEVELOPMENT</span><h2>مساحة العمل</h2></div><button className="secondary" onClick={loadFiles}>تحديث الملفات</button></div>
      <p className="muted">إدارة ملفات محدودة الامتدادات داخل مجلد workspace. الميزة معطلة افتراضياً وتعمل محلياً بعد تفعيلها.</p>
      <div className="editor-grid"><aside><h3>الملفات</h3>{files.length?files.map(f=><button className="file" key={f.path} onClick={()=>openFile(f.path)}>{f.path}</button>):<p className="muted">لا توجد ملفات معروضة.</p>}</aside>
        <div className="editor"><div className="editor-head"><strong>{selected || 'لم يتم اختيار ملف'}</strong><button className="secondary" disabled={!selected} onClick={saveFile}>حفظ التعديلات</button></div><textarea className="code" value={content} onChange={e=>setContent(e.target.value)} placeholder="اختر ملفاً من القائمة لعرض محتواه..." /></div></div>
    </section>
    <footer>NOOR ARENA AI · نسخة تطوير أولية مستقلة</footer>
  </main>;
}
