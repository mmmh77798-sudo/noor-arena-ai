import { NextRequest, NextResponse } from 'next/server';
import {
  approveTask,
  updateTaskStatus,
  UserError
} from '@/lib/agents/task-engine';
import {
  getAllTasks,
  getTask,
  getTasksByProject,
  updateStoredTask
} from '@/lib/agents/store';
import {
  internalErrorResponse,
  invalidJsonResponse,
  isBodyTooLarge,
  payloadTooLargeResponse
} from '@/lib/api-utils';

export const runtime = 'nodejs';

const MAX_BODY_BYTES = 65_536;
const MAX_TASK_ID_LENGTH = 100;
const MAX_RESULT_LENGTH = 10_000;

export async function GET(req: NextRequest) {
  try {
    const projectId = req.nextUrl.searchParams.get('projectId');

    const tasks = projectId
      ? getTasksByProject(projectId)
      : getAllTasks();

    return NextResponse.json({
      tasks,
      count: tasks.length
    });
  } catch (error) {
    return internalErrorResponse('tasks:list', error);
  }
}

export async function POST(req: NextRequest) {
  if (isBodyTooLarge(req, MAX_BODY_BYTES)) {
    return payloadTooLargeResponse();
  }

  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return invalidJsonResponse();
    }

    if (typeof body !== 'object' || body === null) {
      return invalidJsonResponse();
    }

    const { action, taskId, status, result } = body as Record<
      string,
      unknown
    >;

    if (
      typeof taskId !== 'string' ||
      !taskId ||
      taskId.length > MAX_TASK_ID_LENGTH
    ) {
      return NextResponse.json(
        { error: 'معرّف المهمة غير صالح.' },
        { status: 400 }
      );
    }

    const task = getTask(taskId);

    if (!task) {
      return NextResponse.json(
        { error: 'المهمة غير موجودة.' },
        { status: 404 }
      );
    }

    let updated;

    if (action === 'approve') {
      updated = approveTask(task);
    } else if (action === 'update') {
      const allowed = ['running', 'completed', 'failed'];

      if (typeof status !== 'string' || !allowed.includes(status)) {
        return NextResponse.json(
          { error: 'حالة المهمة غير صالحة.' },
          { status: 400 }
        );
      }

      if (result !== undefined) {
        if (typeof result !== 'string') {
          return NextResponse.json(
            { error: 'نتيجة المهمة يجب أن تكون نصاً.' },
            { status: 400 }
          );
        }

        if (result.length > MAX_RESULT_LENGTH) {
          return NextResponse.json(
            { error: 'نتيجة المهمة طويلة جداً.' },
            { status: 400 }
          );
        }
      }

      updated = updateTaskStatus(
        task,
        status as 'running' | 'completed' | 'failed',
        result as string | undefined
      );
    } else {
      return NextResponse.json(
        { error: 'الإجراء غير معروف.' },
        { status: 400 }
      );
    }

    updateStoredTask(updated);

    return NextResponse.json({
      success: true,
      task: updated
    });
  } catch (error) {
    if (error instanceof UserError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return internalErrorResponse('tasks:update', error);
  }
}
