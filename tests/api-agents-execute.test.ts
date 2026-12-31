import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/agents/execute/route';
import { fakeRequest } from './helpers/fake-request';
import {
  getTask,
  saveProject,
  updateStoredTask
} from '@/lib/agents/store';
import { createProjectPlan } from '@/lib/agents/orchestrator';
import { approveTask } from '@/lib/agents/task-engine';

const FAKE_KEY = 'test-key-not-real-1234567890';

function stubProviderEnv() {
  vi.stubEnv('AI_BASE_URL', 'https://mock-ai.example.com/v1');
  vi.stubEnv('AI_API_KEY', FAKE_KEY);
  vi.stubEnv('AI_MODEL', 'mock-model');
  vi.stubEnv('AI_TIMEOUT_MS', '');
  vi.stubEnv('AI_MAX_INPUT_CHARS', '');
  vi.stubEnv('AI_MAX_OUTPUT_CHARS', '');
}

function okResponse(content: unknown) {
  return new Response(
    JSON.stringify({ choices: [{ message: { content } }] }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    }
  );
}

function seed(objective: string) {
  return saveProject(createProjectPlan(objective));
}

beforeEach(() => {
  stubProviderEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('POST /api/agents/execute — validation', () => {
  it('returns 400 for malformed JSON', async () => {
    const res = await POST(fakeRequest({ body: '{ broken', url: 'http://localhost/api/agents/execute' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when taskId is missing', async () => {
    const res = await POST(fakeRequest({ body: {}, url: 'http://localhost/api/agents/execute' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('معرّف المهمة غير صالح.');
  });

  it('returns 400 when taskId is not a string', async () => {
    const res = await POST(fakeRequest({ body: { taskId: 42 }, url: 'http://localhost/api/agents/execute' }));
    expect(res.status).toBe(400);
  });

  it('returns 413 when the declared body is too large', async () => {
    const res = await POST(
      fakeRequest({
        body: { taskId: 'x' },
        contentLength: 17_000,
        url: 'http://localhost/api/agents/execute'
      })
    );
    expect(res.status).toBe(413);
  });
});

describe('POST /api/agents/execute — state mapping', () => {
  it('returns 404 for an unknown task', async () => {
    const res = await POST(
      fakeRequest({ body: { taskId: 'nope' }, url: 'http://localhost/api/agents/execute' })
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe('المهمة غير موجودة.');
  });

  it('returns 409 for a task awaiting approval without approvedAt', async () => {
    const project = seed('مشروع اختباري عبر المسار للموافقات');
    const designer = project.tasks.find(t => t.assignedTo === 'designer')!;

    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const res = await POST(
      fakeRequest({ body: { taskId: designer.id }, url: 'http://localhost/api/agents/execute' })
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('موافقة');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns 503 with an Arabic message when the provider is not configured', async () => {
    const project = seed('مشروع اختباري عبر المسار للمزوّد غير المهيأ');
    const analyst = project.tasks.find(t => t.assignedTo === 'analyst')!;

    vi.stubEnv('AI_BASE_URL', '');
    vi.stubEnv('AI_API_KEY', '');
    vi.stubEnv('AI_MODEL', '');

    const res = await POST(
      fakeRequest({ body: { taskId: analyst.id }, url: 'http://localhost/api/agents/execute' })
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toContain('غير مُعد');
    expect(getTask(analyst.id)?.status).toBe('pending');
  });
});

describe('POST /api/agents/execute — provider interaction', () => {
  it('executes an approved researcher task and returns the execution payload', async () => {
    const project = seed('مشروع اختباري عبر المسار لتنفيذ وكيل البحث');
    const researcher = project.tasks.find(t => t.assignedTo === 'researcher')!;

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse('تقرير بحثي')));

    const res = await POST(
      fakeRequest({ body: { taskId: researcher.id }, url: 'http://localhost/api/agents/execute' })
    );
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.execution.result).toBe('تقرير بحثي');
    expect(body.execution.provider).toBe('openai-compatible');
    expect(body.execution.model).toBe('mock-model');
    expect(body.task.status).toBe('completed');
    expect(body.disclaimer).toContain('لم تُنشأ');
  });

  it('executes a developer task after approval', async () => {
    const project = seed('مشروع اختباري عبر المسار لمطور معتمد');
    const developer = project.tasks.find(t => t.assignedTo === 'developer')!;
    updateStoredTask(approveTask(developer));

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse('مواصفات تقنية')));

    const res = await POST(
      fakeRequest({ body: { taskId: developer.id }, url: 'http://localhost/api/agents/execute' })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.task.status).toBe('completed');
  });

  it('returns 502 with the safe Arabic auth message on provider HTTP 401 and marks the task failed', async () => {
    const project = seed('مشروع اختباري عبر المسار لفشل المصادقة');
    const analyst = project.tasks.find(t => t.assignedTo === 'analyst')!;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('provider secret dump', { status: 401 }))
    );

    const res = await POST(
      fakeRequest({ body: { taskId: analyst.id }, url: 'http://localhost/api/agents/execute' })
    );
    expect(res.status).toBe(502);

    const body = await res.json();
    expect(body.error).toBe(
      'فشل المصادقة مع مزوّد الذكاء الاصطناعي. تحقق من مفتاح الـ API.'
    );
    const raw = JSON.stringify(body);
    expect(raw).not.toContain('provider secret dump');
    expect(raw).not.toContain(FAKE_KEY);

    expect(getTask(analyst.id)?.status).toBe('failed');
    expect(getTask(analyst.id)?.result).toBe(
      'فشل المصادقة مع مزوّد الذكاء الاصطناعي. تحقق من مفتاح الـ API.'
    );
  });
});
