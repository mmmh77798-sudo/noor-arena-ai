import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AgentExecutionError,
  executeAgentTask
} from '@/lib/agents/executor';
import { approveTask } from '@/lib/agents/task-engine';
import {
  getTask,
  saveProject,
  updateStoredTask
} from '@/lib/agents/store';
import { createProjectPlan } from '@/lib/agents/orchestrator';

const FAKE_KEY = 'test-key-not-real-1234567890';

function stubProviderEnv(overrides: Record<string, string> = {}) {
  vi.stubEnv('AI_BASE_URL', 'https://mock-ai.example.com/v1');
  vi.stubEnv('AI_API_KEY', FAKE_KEY);
  vi.stubEnv('AI_MODEL', 'mock-model');
  vi.stubEnv('AI_TIMEOUT_MS', '');
  vi.stubEnv('AI_MAX_INPUT_CHARS', '');
  vi.stubEnv('AI_MAX_OUTPUT_CHARS', '');
  for (const [key, value] of Object.entries(overrides)) {
    vi.stubEnv(key, value);
  }
}

function okResponse(content: unknown, status = 200) {
  return new Response(
    JSON.stringify({ choices: [{ message: { content } }] }),
    {
      status,
      headers: { 'Content-Type': 'application/json' }
    }
  );
}

function seedProject(objective: string) {
  return saveProject(createProjectPlan(objective));
}

function taskByRole(
  project: ReturnType<typeof seedProject>,
  role: string
) {
  const task = project.tasks.find(t => t.assignedTo === role);
  if (!task) throw new Error(`no task for role ${role}`);
  return task;
}

beforeEach(() => {
  stubProviderEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('executeAgentTask — approval gate', () => {
  it('refuses a designer task awaiting approval without calling the provider', async () => {
    const project = seedProject('مشروع اختباري للبوابة البحثية المعتمدة');
    const designer = taskByRole(project, 'designer');
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    await expect(executeAgentTask(designer.id)).rejects.toMatchObject({
      name: 'AgentExecutionError',
      code: 'APPROVAL_REQUIRED'
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    // State untouched.
    expect(getTask(designer.id)?.status).toBe('awaiting_approval');
  });

  it('executes a designer task after explicit approval', async () => {
    const project = seedProject('مشروع اختباري للموافقة على التصميم المعتمد');
    const designer = taskByRole(project, 'designer');
    updateStoredTask(approveTask(designer));

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse('وصف الواجهات')));
    const execution = await executeAgentTask(designer.id);

    expect(execution.result).toBe('وصف الواجهات');
    expect(getTask(designer.id)?.status).toBe('completed');
    expect(getTask(designer.id)?.result).toBe('وصف الواجهات');
  });
});

describe('executeAgentTask — happy path', () => {
  it('executes a researcher task and stores the advisory result', async () => {
    const project = seedProject('مشروع اختباري لتنفيذ البحث عبر المحرك');
    const researcher = taskByRole(project, 'researcher');

    const fetchSpy = vi.fn().mockResolvedValue(okResponse('ملخص بحثي مقترح'));
    vi.stubGlobal('fetch', fetchSpy);

    const execution = await executeAgentTask(researcher.id);

    expect(execution.agentId).toBe('researcher');
    expect(execution.agentName).toBe('NOOR RESEARCHER');
    expect(execution.result).toBe('ملخص بحثي مقترح');
    expect(execution.provider).toBe('openai-compatible');
    expect(execution.model).toBe('mock-model');
    expect(execution.truncated).toBe(false);
    expect(typeof execution.durationMs).toBe('number');

    // Key travels only in the Authorization header of the outgoing request.
    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${FAKE_KEY}`
    );

    const stored = getTask(researcher.id);
    expect(stored?.status).toBe('completed');
    expect(stored?.result).toBe('ملخص بحثي مقترح');
  });

  it('gives each role a distinct system prompt', async () => {
    const project = seedProject('مشروع اختباري لتمييز موجهات الأدوار');
    const roles = ['analyst', 'researcher', 'tester'];
    const seen: string[] = [];

    for (const role of roles) {
      const task = taskByRole(project, role);
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse('نص')));
      await executeAgentTask(task.id);
      const [, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock
        .calls[0] as [string, RequestInit];
      const parsed = JSON.parse(String(init.body));
      seen.push(parsed.messages[0].content);
      vi.unstubAllGlobals();
    }

    expect(new Set(seen).size).toBe(3);
    for (const prompt of seen) {
      expect(prompt.length).toBeGreaterThan(20);
      // The shared guard travels in the user message (not the system prompt)
      expect(prompt).not.toContain(FAKE_KEY);
    }
  });
});

describe('executeAgentTask — guards', () => {
  it('throws TASK_NOT_FOUND for an unknown id and never calls the provider', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    await expect(executeAgentTask('does-not-exist')).rejects.toMatchObject({
      code: 'TASK_NOT_FOUND'
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('throws INVALID_STATE for an already completed task', async () => {
    const project = seedProject('مشروع اختباري للمهمة المكتملة');
    const analyst = taskByRole(project, 'analyst');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse('نتيجة')));
    await executeAgentTask(analyst.id);

    await expect(executeAgentTask(analyst.id)).rejects.toMatchObject({
      code: 'INVALID_STATE'
    });
  });

  it('throws AI_UNAVAILABLE without touching task state when the provider is not configured', async () => {
    const project = seedProject('مشروع اختباري للمزوّد غير المهيأ');
    const analyst = taskByRole(project, 'analyst');

    vi.stubEnv('AI_BASE_URL', '');
    vi.stubEnv('AI_API_KEY', '');
    vi.stubEnv('AI_MODEL', '');
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    await expect(executeAgentTask(analyst.id)).rejects.toMatchObject({
      code: 'AI_UNAVAILABLE'
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(getTask(analyst.id)?.status).toBe('pending');
  });

  it('marks the task failed with a safe Arabic message on provider failure and allows retry', async () => {
    const project = seedProject('مشروع اختباري لفشل المزوّد وإمكانية إعادة المحاولة');
    const analyst = taskByRole(project, 'analyst');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('provider secret dump', { status: 401 }))
    );

    await expect(executeAgentTask(analyst.id)).rejects.toMatchObject({
      name: 'AiAuthenticationError'
    });

    const failed = getTask(analyst.id);
    expect(failed?.status).toBe('failed');
    expect(failed?.result).toBe(
      'فشل المصادقة مع مزوّد الذكاء الاصطناعي. تحقق من مفتاح الـ API.'
    );
    expect(JSON.stringify(failed)).not.toContain('provider secret dump');

    // Retry path: failed → running → completed
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse('نتيجة بعد إعادة المحاولة')));
    const execution = await executeAgentTask(analyst.id);
    expect(execution.result).toBe('نتيجة بعد إعادة المحاولة');
    expect(getTask(analyst.id)?.status).toBe('completed');
  });
});
