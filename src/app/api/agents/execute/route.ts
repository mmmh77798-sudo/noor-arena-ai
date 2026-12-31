import { NextRequest, NextResponse } from 'next/server';
import {
  AgentExecutionError,
  executeAgentTask
} from '@/lib/agents/executor';
import { getTask } from '@/lib/agents/store';
import { AiError } from '@/lib/ai/errors';
import {
  internalErrorResponse,
  invalidJsonResponse,
  isBodyTooLarge,
  payloadTooLargeResponse
} from '@/lib/api-utils';

export const runtime = 'nodejs';

const MAX_BODY_BYTES = 16_384;
const MAX_TASK_ID_LENGTH = 100;

const ERROR_STATUS: Record<AgentExecutionError['code'], number> = {
  TASK_NOT_FOUND: 404,
  APPROVAL_REQUIRED: 409,
  INVALID_STATE: 409,
  AI_UNAVAILABLE: 503
};

export async function POST(req: NextRequest) {
  if (isBodyTooLarge(req, MAX_BODY_BYTES)) {
    return payloadTooLargeResponse();
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return invalidJsonResponse();
  }

  const rawTaskId =
    typeof body === 'object' && body !== null
      ? (body as Record<string, unknown>).taskId
      : undefined;

  if (typeof rawTaskId !== 'string') {
    return NextResponse.json(
      { error: 'معرّف المهمة غير صالح.' },
      { status: 400 }
    );
  }

  const taskId = rawTaskId.trim();

  if (!taskId || taskId.length > MAX_TASK_ID_LENGTH) {
    return NextResponse.json(
      { error: 'معرّف المهمة غير صالح.' },
      { status: 400 }
    );
  }

  try {
    const execution = await executeAgentTask(taskId);

    return NextResponse.json({
      success: true,
      execution,
      task: getTask(taskId),
      disclaimer:
        'مخرجات إرشادية نصية من الذكاء الاصطناعي — لم تُنشأ أو تُعدّل أي ملفات أو أنظمة.'
    });
  } catch (error) {
    if (error instanceof AgentExecutionError) {
      // Messages are Arabic and safe to display.
      return NextResponse.json(
        { error: error.message },
        { status: ERROR_STATUS[error.code] ?? 400 }
      );
    }

    if (error instanceof AiError) {
      // userMessage is Arabic and safe to display; details stay server-side.
      return NextResponse.json(
        { error: error.userMessage },
        { status: 502 }
      );
    }

    return internalErrorResponse('agents:execute', error);
  }
}
