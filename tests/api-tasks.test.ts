import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/tasks/route';
import { fakeRequest } from './helpers/fake-request';
import { createProjectPlan } from '@/lib/agents/orchestrator';
import { getTask, saveProject } from '@/lib/agents/store';

function seedProject(objective = 'مشروع اختباري لمسارات المهام') {
  return saveProject(createProjectPlan(objective));
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('GET /api/tasks', () => {
  it('lists all tasks', async () => {
    seedProject();
    const res = await GET(fakeRequest({ url: 'http://localhost/api/tasks' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.count).toBe(body.tasks.length);
    expect(body.count).toBeGreaterThan(0);
  });

  it('filters tasks by projectId', async () => {
    const project = seedProject('مشروع اختباري لتصفية المهام');
    const res = await GET(
      fakeRequest({ url: `http://localhost/api/tasks?projectId=${project.id}` })
    );
    const body = await res.json();
    expect(body.count).toBe(5);
  });
});

describe('POST /api/tasks — validation', () => {
  it('returns 400 for malformed JSON', async () => {
    const res = await POST(fakeRequest({ body: '{ broken' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when taskId is missing', async () => {
    const res = await POST(
      fakeRequest({ body: { action: 'approve' } })
    );
    expect(res.status).toBe(400);
  });

  it('returns 400 for unknown actions', async () => {
    const project = seedProject('مشروع اختباري للإجراء غير المعروف');
    const res = await POST(
      fakeRequest({ body: { action: 'delete', taskId: project.tasks[0].id } })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('الإجراء غير معروف.');
  });

  it('returns 400 for an invalid status value', async () => {
    const project = seedProject('مشروع اختباري للحالة غير الصالحة');
    const res = await POST(
      fakeRequest({
        body: { action: 'update', taskId: project.tasks[0].id, status: 'bogus' }
      })
    );
    expect(res.status).toBe(400);
  });

  it('returns 404 for a non-existent task', async () => {
    const res = await POST(
      fakeRequest({ body: { action: 'approve', taskId: 'nope' } })
    );
    expect(res.status).toBe(404);
  });

  it('returns 413 when the body is too large', async () => {
    const res = await POST(
      fakeRequest({
        body: { action: 'approve', taskId: 'x' },
        contentLength: 10_000_000
      })
    );
    expect(res.status).toBe(413);
  });

  it('returns 400 when result is not a string', async () => {
    const project = seedProject('مشروع اختباري لأنواع النتائج');
    const task = project.tasks[0];
    const res = await POST(
      fakeRequest({
        body: { action: 'update', taskId: task.id, status: 'running', result: 123 }
      })
    );
    expect(res.status).toBe(400);
  });
});

describe('POST /api/tasks — lifecycle', () => {
  it('runs the full approval → running → completed flow', async () => {
    const project = seedProject('مشروع اختباري لدورة الحياة الكاملة');
    const gated = project.tasks.find(t => t.requiresApproval)!;

    // cannot run before approval
    const blocked = await POST(
      fakeRequest({
        body: { action: 'update', taskId: gated.id, status: 'running' }
      })
    );
    expect(blocked.status).toBe(400);

    // wrong state order: approval of a non-gated task fails
    const plain = project.tasks.find(t => !t.requiresApproval)!;
    const plainApprove = await POST(
      fakeRequest({ body: { action: 'approve', taskId: plain.id } })
    );
    expect(plainApprove.status).toBe(400);

    // approve the gated task
    const approved = await POST(
      fakeRequest({ body: { action: 'approve', taskId: gated.id } })
    );
    expect(approved.status).toBe(200);
    const approvedBody = await approved.json();
    expect(approvedBody.task.approvedAt).toBeTruthy();
    expect(approvedBody.task.status).toBe('pending');

    // run it
    const running = await POST(
      fakeRequest({
        body: { action: 'update', taskId: gated.id, status: 'running' }
      })
    );
    expect(running.status).toBe(200);

    // complete it with a result
    const completed = await POST(
      fakeRequest({
        body: {
          action: 'update',
          taskId: gated.id,
          status: 'completed',
          result: 'تم إنجاز المهمة'
        }
      })
    );
    expect(completed.status).toBe(200);

    const stored = getTask(gated.id)!;
    expect(stored.status).toBe('completed');
    expect(stored.result).toBe('تم إنجاز المهمة');
  });

  it('refuses to modify a completed task', async () => {
    const project = seedProject('مشروع اختباري لمنع تعديل المكتمل');
    const task = project.tasks.find(t => !t.requiresApproval)!;

    await POST(
      fakeRequest({
        body: { action: 'update', taskId: task.id, status: 'running' }
      })
    );
    await POST(
      fakeRequest({
        body: {
          action: 'update',
          taskId: task.id,
          status: 'completed',
          result: 'نتيجة'
        }
      })
    );

    const res = await POST(
      fakeRequest({
        body: { action: 'update', taskId: task.id, status: 'failed' }
      })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('لا يمكن تعديل مهمة مكتملة.');

    const reapprove = await POST(
      fakeRequest({ body: { action: 'approve', taskId: task.id } })
    );
    expect(reapprove.status).toBe(400);
  });
});
