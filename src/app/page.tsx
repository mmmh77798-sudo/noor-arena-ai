'use client';

import { useState } from 'react';

type FileItem = { path: string; size: number };

type AgentTask = {
  id: string;
  title: string;
  description: string;
  assignedTo: string;
  status: string;
  requiresApproval: boolean;
  approvedAt?: string;
  result?: string;
};

type ProjectPlan = {
  id: string;
  objective: string;
  tasks: AgentTask[];
  createdAt: string;
};

const agentNames: Record<string, string> = {
  manager: 'NOOR ORCHESTRATOR',
  researcher: 'NOOR RESEARCHER',
  analyst: 'NOOR ANALYST',
  designer: 'NOOR DESIGNER',
  developer: 'NOOR DEVELOPER',
  tester: 'NOOR TESTER'
};

const statusNames: Record<string, string> = {
  pending: 'معلقة',
  running: 'قيد التنفيذ',
  completed: 'مكتملة',
  failed: 'فشلت',
  awaiting_approval: 'بانتظار الموافقة'
};

export default function Home() {
  const [prompt, setPrompt] = useState('');
  const [plan, setPlan] = useState('');
  const [project, setProject] = useState<ProjectPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [selected, setSelected] = useState('');
  const [content, setContent] = useState('');
  const [notice, setNotice] = useState('');

  async function buildPlan() {
    setBusy(true);
    setNotice('');
    setPlan('');
    setProject(null);

    try {
      const r = await fetch('/api/builder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt })
      });

      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'حدث خطأ');

      setProject(d.project || null);

      setPlan(
        d.result ||
        (d.plan || []).map((x: string, i: number) =>
          `${i + 1}. ${x}`
        ).join('\n') +
        '\n\n' + (d.note || '')
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'تعذر إكمال الطلب');
    } finally {
      setBusy(false);
    }
  }

  async function controlTask(taskId: string, action: string, status?: string) {
    try {
      const result = status === 'completed'
        ? window.prompt('اكتب نتيجة المهمة:')
        : undefined;

      if (status === 'completed' && result === null) return;

      const r = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId,
          action,
          status,
          result
        })
      });

      const d = await r.json();

      if (!r.ok) throw new Error(d.error || 'تعذر تحديث المهمة');

      setProject(current => {
        if (!current) return current;

        return {
          ...current,
          tasks: current.tasks.map(task =>
            task.id === taskId ? d.task : task
          )
        };
      });

      setNotice('تم تحديث المهمة بنجاح');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'حدث خطأ');
    }
  }

  async function loadFiles() {
    const r = await fetch('/api/workspace');
    const d = await r.json();

    if (!r.ok) {
      setNotice(d.error);
      return;
    }

    setFiles(d.files || []);
    setNotice('تم تحديث قائمة الملفات');
  }

  async function openFile(file: string) {
    const r = await fetch(`/api/workspace?file=${encodeURIComponent(file)}`);
    const d = await r.json();

    if (!r.ok) {
      setNotice(d.error);
      return;
    }

    setSelected(file);
    setContent(d.content);
  }

  async function saveFile() {
    const r = await fetch('/api/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: selected, content })
    });

    const d = await r.json();
    setNotice(r.ok ? 'تم حفظ الملف' : d.error);
  }

  return (
    <main className="shell">
      <header>
        <div className="brand-mark">N</div>
        <div>
          <h1>NOOR ARENA AI</h1>
          <p>منصة الذكاء الاصطناعي وبناء المشاريع</p>
        </div>
        <span className="version">{`v${process.env.NEXT_PUBLIC_APP_VERSION ?? '0.8.0'}`}</span>
      </header>

      <section className="hero">
        <span className="eyebrow">NOOR AI BUILDER</span>
        <h2>حوّل فكرتك إلى مشروع رقمي</h2>
        <p>
          اكتب وصف المشروع ليقوم المدير الرئيسي بتحليله
          وتوزيع المهام على الوكلاء.
        </p>

        <textarea
          value={prompt}
          onChange={e => setPrompt(e.target.value)}
          placeholder="اكتب وصف المشروع..."
        />

        <button
          onClick={buildPlan}
          disabled={busy || prompt.trim().length < 8}
        >
          {busy ? 'جارٍ تحليل المشروع...' : 'حلّل المشروع ووزّع المهام'}
        </button>

        {notice && <p className="notice">{notice}</p>}

        {plan && (
          <article className="result">
            <h3>خطة المشروع</h3>
            <pre>{plan}</pre>
          </article>
        )}
      </section>

      {project && (
        <section className="agent-board">
          <div className="section-title">
            <div>
              <span className="eyebrow">NOOR AGENT SYSTEM</span>
              <h2>لوحة إدارة الوكلاء</h2>
            </div>
            <span className="version">{`v${process.env.NEXT_PUBLIC_APP_VERSION ?? '0.8.0'}`}</span>
          </div>

          <article className="result">
            <h3>هدف المشروع</h3>
            <p>{project.objective}</p>
            <p className="muted">رقم المشروع: {project.id}</p>
          </article>

          <h3>المهام الموزعة</h3>

          <div className="task-list">
            {project.tasks.map((task, index) => (
              <article className="task-card" key={task.id}>
                <div className="task-heading">
                  <strong>{index + 1}. {task.title}</strong>
                  <span className="task-status">
                    {statusNames[task.status] || task.status}
                  </span>
                </div>

                <p>{task.description}</p>

                <p>
                  <strong>الوكيل:</strong>{' '}
                  {agentNames[task.assignedTo] || task.assignedTo}
                </p>

                {task.requiresApproval && (
                  <p>
                    <strong>الموافقة:</strong>{' '}
                    {task.approvedAt ? 'تمت الموافقة' : 'مطلوبة'}
                  </p>
                )}

                {task.result && (
                  <p><strong>النتيجة:</strong> {task.result}</p>
                )}

                <div className="task-actions">
                  {task.requiresApproval &&
                    !task.approvedAt &&
                    task.status === 'awaiting_approval' && (
                      <button onClick={() =>
                        controlTask(task.id, 'approve')
                      }>
                        موافقة
                      </button>
                    )}

                  {task.status === 'pending' && (
                    <button onClick={() =>
                      controlTask(task.id, 'update', 'running')
                    }>
                      بدء المهمة
                    </button>
                  )}

                  {task.status === 'running' && (
                    <>
                      <button onClick={() =>
                        controlTask(task.id, 'update', 'completed')
                      }>
                        إنجاز المهمة
                      </button>

                      <button className="secondary" onClick={() =>
                        controlTask(task.id, 'update', 'failed')
                      }>
                        تسجيل الفشل
                      </button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>

          <p className="muted">
            التحكم الحالي يدير حالات المهام ويسجل النتائج،
            ولا يعني أن الوكلاء ينفذون المهام آلياً.
          </p>
        </section>
      )}

      <section className="workspace">
        <div className="section-title">
          <div>
            <span className="eyebrow">DEVELOPMENT</span>
            <h2>مساحة العمل</h2>
          </div>
          <button className="secondary" onClick={loadFiles}>
            تحديث الملفات
          </button>
        </div>

        <p className="muted">
          إدارة ملفات محدودة الامتدادات داخل مجلد workspace.
        </p>

        <div className="editor-grid">
          <aside>
            <h3>الملفات</h3>
            {files.length ? files.map(f => (
              <button
                className="file"
                key={f.path}
                onClick={() => openFile(f.path)}
              >
                {f.path}
              </button>
            )) : (
              <p className="muted">لا توجد ملفات معروضة.</p>
            )}
          </aside>

          <div className="editor">
            <div className="editor-head">
              <strong>{selected || 'لم يتم اختيار ملف'}</strong>
              <button
                className="secondary"
                disabled={!selected}
                onClick={saveFile}
              >
                حفظ التعديلات
              </button>
            </div>

            <textarea
              className="code"
              value={content}
              onChange={e => setContent(e.target.value)}
              placeholder="اختر ملفاً لعرض محتواه..."
            />
          </div>
        </div>
      </section>

      <footer>NOOR ARENA AI · نظام إدارة الوكلاء</footer>
    </main>
  );
}
