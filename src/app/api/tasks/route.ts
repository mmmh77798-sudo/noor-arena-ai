import { NextRequest, NextResponse } from 'next/server';
import {
  approveTask,
  updateTaskStatus
} from '@/lib/agents/task-engine';
import {
  getAllTasks,
  getTask,
  getTasksByProject,
  updateStoredTask
} from '@/lib/agents/store';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const projectId = req.nextUrl.searchParams.get('projectId');

  const tasks = projectId
    ? getTasksByProject(projectId)
    : getAllTasks();

  return NextResponse.json({
    tasks,
    count: tasks.length
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, taskId, status, result } = body;

    if (typeof taskId !== 'string' || !taskId) {
      return NextResponse.json(
        { error: 'معرّف المهمة مطلوب.' },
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

      if (!allowed.includes(status)) {
        return NextResponse.json(
          { error: 'حالة المهمة غير صالحة.' },
          { status: 400 }
        );
      }

      if (result !== undefined && typeof result !== 'string') {
        return NextResponse.json(
          { error: 'نتيجة المهمة يجب أن تكون نصاً.' },
          { status: 400 }
        );
      }

      updated = updateTaskStatus(task, status, result);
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
    return NextResponse.json(
      {
        error: error instanceof Error
          ? error.message
          : 'تعذر تحديث المهمة.'
      },
      { status: 400 }
    );
  }
}
