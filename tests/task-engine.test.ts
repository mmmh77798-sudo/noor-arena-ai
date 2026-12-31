import { describe, expect, it } from 'vitest';
import {
  approveTask,
  createTaskRecords,
  updateTaskStatus,
  UserError
} from '@/lib/agents/task-engine';
import type { AgentTask } from '@/lib/agents/types';

function makeTask(overrides: Partial<AgentTask> = {}): AgentTask {
  return {
    id: 'task-1',
    title: 'مهمة اختبارية',
    description: 'وصف',
    assignedTo: 'developer',
    status: 'pending',
    requiresApproval: false,
    ...overrides
  };
}

describe('createTaskRecords', () => {
  it('sets pending for tasks that do not need approval', () => {
    const [rec] = createTaskRecords([makeTask()]);
    expect(rec.status).toBe('pending');
    expect(rec.updatedAt).toBeTruthy();
  });

  it('sets awaiting_approval for tasks that require it', () => {
    const [rec] = createTaskRecords([makeTask({ requiresApproval: true })]);
    expect(rec.status).toBe('awaiting_approval');
  });
});

describe('approval gating', () => {
  it('blocks running an approval-gated task before approval', () => {
    const [rec] = createTaskRecords([makeTask({ requiresApproval: true })]);
    expect(() => updateTaskStatus(rec, 'running')).toThrowError(UserError);
    expect(() => updateTaskStatus(rec, 'running')).toThrowError(
      'هذه المهمة تحتاج إلى موافقة قبل التنفيذ.'
    );
  });

  it('blocks completing an approval-gated task before approval', () => {
    const [rec] = createTaskRecords([makeTask({ requiresApproval: true })]);
    expect(() => updateTaskStatus(rec, 'completed')).toThrowError(UserError);
  });

  it('allows running and completing after approval', () => {
    const [rec] = createTaskRecords([makeTask({ requiresApproval: true })]);
    const approved = approveTask(rec);
    expect(approved.status).toBe('pending');
    expect(approved.approvedAt).toBeTruthy();

    const running = updateTaskStatus(approved, 'running');
    expect(running.status).toBe('running');

    const completed = updateTaskStatus(running, 'completed', 'تم');
    expect(completed.status).toBe('completed');
    expect(completed.result).toBe('تم');
  });

  it('rejects approval of a task that does not require it', () => {
    const [rec] = createTaskRecords([makeTask()]);
    expect(() => approveTask(rec)).toThrowError(
      'هذه المهمة لا تتطلب موافقة.'
    );
  });

  it('stores a valid approval timestamp', () => {
    const [rec] = createTaskRecords([makeTask({ requiresApproval: true })]);
    const approved = approveTask(rec);
    expect(Date.parse(approved.approvedAt as string)).not.toBeNaN();
  });
});

describe('completed task immutability', () => {
  it('prevents any further status change once completed', () => {
    const [rec] = createTaskRecords([makeTask()]);
    const running = updateTaskStatus(rec, 'running');
    const completed = updateTaskStatus(running, 'completed', 'تم');

    expect(() => updateTaskStatus(completed, 'running')).toThrowError(
      'لا يمكن تعديل مهمة مكتملة.'
    );
    expect(() => updateTaskStatus(completed, 'failed')).toThrowError(
      'لا يمكن تعديل مهمة مكتملة.'
    );
  });

  it('prevents re-approving a completed task', () => {
    const [rec] = createTaskRecords([makeTask({ requiresApproval: true })]);
    const approved = approveTask(rec);
    const running = updateTaskStatus(approved, 'running');
    const completed = updateTaskStatus(running, 'completed');

    expect(() => approveTask(completed)).toThrowError(
      'لا يمكن الموافقة على المهمة في حالتها الحالية.'
    );
  });

  it('keeps the previous result when updating without a new one', () => {
    const [rec] = createTaskRecords([makeTask()]);
    const running = updateTaskStatus(rec, 'running');
    const completed = updateTaskStatus(running, 'completed', 'نتيجة');
    expect(completed.result).toBe('نتيجة');
  });
});
