import { AgentTask, TaskStatus } from './types';

export interface TaskRecord extends AgentTask {
  result?: string;
  updatedAt: string;
  approvedAt?: string;
}

export function updateTaskStatus(
  task: TaskRecord,
  status: TaskStatus,
  result?: string
): TaskRecord {
  if (task.requiresApproval && !task.approvedAt) {
    if (status === 'running' || status === 'completed') {
      throw new Error('هذه المهمة تحتاج إلى موافقة قبل التنفيذ.');
    }
  }

  if (task.status === 'completed') {
    throw new Error('لا يمكن تعديل مهمة مكتملة.');
  }

  return {
    ...task,
    status,
    result: result ?? task.result,
    updatedAt: new Date().toISOString()
  };
}

export function approveTask(task: TaskRecord): TaskRecord {
  if (!task.requiresApproval) {
    throw new Error('هذه المهمة لا تتطلب موافقة.');
  }

  if (task.status !== 'pending' && task.status !== 'awaiting_approval') {
    throw new Error('لا يمكن الموافقة على المهمة في حالتها الحالية.');
  }

  return {
    ...task,
    status: 'pending',
    approvedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

export function createTaskRecords(tasks: AgentTask[]): TaskRecord[] {
  return tasks.map(task => ({
    ...task,
    status: task.requiresApproval ? 'awaiting_approval' : 'pending',
    updatedAt: new Date().toISOString()
  }));
}
