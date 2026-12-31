/**
 * NOOR AGENT EXECUTOR — server-only module.
 *
 * Executes ONE stored agent task through the central AI provider engine
 * (`@/lib/ai/provider`). It never talks to a provider directly, never touches
 * the file system, never runs commands, and never applies the AI output to
 * anything — the result is advisory Arabic text stored on the task record.
 *
 * Guarantees:
 * - Approval gate first: tasks that require approval are refused before any
 *   AI call unless `approvedAt` is set.
 * - Task lifecycle is funnelled through `updateTaskStatus` (task-engine),
 *   so the invariants of the state machine still hold.
 * - The provider key never leaves the engine (server-only, Bearer header).
 * - Failures mark the task `failed` with a safe Arabic message — never with
 *   provider internals — and the task may be retried later.
 *
 * SECURITY: do not import from client components. Route handlers are the
 * intended call sites.
 */

import { chatCompletion } from '@/lib/ai/provider';
import { isAiConfigured } from '@/lib/ai/config';
import { AiError } from '@/lib/ai/errors';
import { getAgent } from './registry';
import { getAllProjects, getTask, updateStoredTask } from './store';
import { updateTaskStatus } from './task-engine';
import type { AgentRole } from './types';

export type AgentExecutionErrorCode =
  | 'TASK_NOT_FOUND'
  | 'APPROVAL_REQUIRED'
  | 'INVALID_STATE'
  | 'AI_UNAVAILABLE';

export class AgentExecutionError extends Error {
  readonly code: AgentExecutionErrorCode;

  constructor(message: string, code: AgentExecutionErrorCode) {
    super(message);
    this.name = 'AgentExecutionError';
    this.code = code;
  }
}

export interface AgentExecutionResult {
  taskId: string;
  agentId: AgentRole;
  agentName: string;
  /** Advisory Arabic text produced by the model. Not applied anywhere. */
  result: string;
  provider: string;
  model: string;
  truncated: boolean;
  durationMs: number;
}

/**
 * Per-role system prompts. Every prompt is explicit that the output is text
 * only and that no files/systems are really changed — agents in NOOR are
 * advisors until a human applies their output.
 */
const ROLE_PROMPTS: Record<AgentRole, string> = {
  manager:
    'أنت NOOR ORCHESTRATOR — المدير الرئيسي. مهمتك تنسيق العمل: ما المطلوب بالضبط، بأي ترتيب، وما المخاطر والقرارات المطلوبة من المالك. أجب بالعربية بإيجاز منظم.',
  researcher:
    'أنت NOOR RESEARCHER — وكيل البحث. قدّم: أسئلة بحثية محددة، مصادر مقترحة للتحقق، ما هو معروف إجمالاً، وما يحتاج تأكيداً خارجياً. لا تدّعِ أنك زرت مصادر؛ اذكرها كمقترحات للتحقق.',
  analyst:
    'أنت NOOR ANALYST — وكيل تحليل المتطلبات. قدّم: تحليل المتطلبات الوظيفية وغير الوظيفية، الافتراضات، المخاطر، ومعايير قبول واضحة وقابلة للفحص.',
  designer:
    'أنت NOOR DESIGNER — وكيل تصميم الواجهات. قدّم: وصف الشاشات وعناصرها، التسلسل البصري، تجربة المستخدم، واعتبارات التصميم المتجاوب — نصاً فقط، دون ادعاء إنتاج صور أو ملفات تصميم.',
  developer:
    'أنت NOOR DEVELOPER — وكيل البرمجة. قدّم: مواصفات تقنية، هيكل ملفات مقترح، مقتطفات كود توضيحية، وقائمة اعتماديات — نصاً فقط؛ لا تدّعِ إنشاء أو تعديل ملفات حقيقية في أي نظام.',
  tester:
    'أنت NOOR TESTER — وكيل الاختبار. قدّم: قائمة فحص جودة، سيناريوهات اختبار (حالات عادية وحدية)، ومؤشرات قبول — نصاً فقط، دون ادعاء تشغيل اختبارات فعلية.'
};

const FALLBACK_PROMPT =
  'أنت وكيل في منصة NOOR ARENA AI. أجب بالعربية بمخرجات نصية فقط، ولا تدّعِ تنفيذ أي تغيير حقيقي في الأنظمة أو الملفات.';

const COMMON_GUARD =
  'تنبيه صارم: مخرجاتك نص استشاري فقط. لا تدّعِ إنشاء أو تعديل ملفات أو قواعد بيانات أو أنظمة، ولا تطلب أو تقترح تنفيذ أوامر تلقائياً، ولا تتعامل مع أي أسرار أو مفاتيح.';

function findProjectObjective(taskId: string): string | null {
  for (const project of getAllProjects()) {
    if (project.tasks.some(task => task.id === taskId)) {
      return project.objective;
    }
  }
  return null;
}

export async function executeAgentTask(
  taskId: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<AgentExecutionResult> {
  const task = getTask(taskId);

  if (!task) {
    throw new AgentExecutionError('المهمة غير موجودة.', 'TASK_NOT_FOUND');
  }

  // Approval gate — before any AI call.
  if (task.requiresApproval && !task.approvedAt) {
    throw new AgentExecutionError(
      'هذه المهمة تحتاج إلى موافقة قبل التنفيذ بالذكاء الاصطناعي.',
      'APPROVAL_REQUIRED'
    );
  }

  if (task.status === 'completed') {
    throw new AgentExecutionError(
      'هذه المهمة مكتملة بالفعل.',
      'INVALID_STATE'
    );
  }

  if (!['pending', 'running', 'failed'].includes(task.status)) {
    throw new AgentExecutionError(
      'لا يمكن تنفيذ المهمة في حالتها الحالية.',
      'INVALID_STATE'
    );
  }

  // Availability gate — before mutating task state.
  if (!isAiConfigured(env)) {
    throw new AgentExecutionError(
      'مزوّد الذكاء الاصطناعي غير مُعد. اضبط متغيرات البيئة ثم حاول مرة أخرى.',
      'AI_UNAVAILABLE'
    );
  }

  const agent = getAgent(task.assignedTo);
  const objective = findProjectObjective(taskId);
  const system = ROLE_PROMPTS[task.assignedTo] ?? FALLBACK_PROMPT;

  const user = [
    `هدف المشروع: ${objective ?? 'غير متوفر'}`,
    `المهمة: ${task.title}`,
    `الوصف: ${task.description}`,
    COMMON_GUARD
  ].join('\n');

  // Funnel lifecycle transitions through the state machine.
  const running = updateTaskStatus(task, 'running');
  updateStoredTask(running);

  try {
    const completion = await chatCompletion(
      {
        temperature: 0.3,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user }
        ]
      },
      env
    );

    const completed = updateTaskStatus(
      running,
      'completed',
      completion.content
    );
    updateStoredTask(completed);

    return {
      taskId,
      agentId: task.assignedTo,
      agentName: agent?.name ?? task.assignedTo,
      result: completion.content,
      provider: completion.provider,
      model: completion.model,
      truncated: completion.truncated,
      durationMs: completion.durationMs
    };
  } catch (error) {
    // Record a safe, Arabic failure on the task — never provider internals.
    // The task remains retryable (failed → running is allowed by the engine).
    const safeMessage =
      error instanceof AiError
        ? error.userMessage
        : 'تعذر الاتصال بمزوّد الذكاء الاصطناعي. حاول مرة أخرى لاحقاً.';

    try {
      const failed = updateTaskStatus(running, 'failed', safeMessage);
      updateStoredTask(failed);
    } catch {
      // Failure bookkeeping must not mask the real error.
    }

    throw error;
  }
}
