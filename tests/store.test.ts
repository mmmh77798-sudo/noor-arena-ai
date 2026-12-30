import { describe, expect, it } from 'vitest';
import {
  getAllProjects,
  getAllTasks,
  getProject,
  getTask,
  getTasksByProject,
  saveProject,
  updateStoredTask
} from '@/lib/agents/store';
import { createProjectPlan } from '@/lib/agents/orchestrator';
import { updateTaskStatus } from '@/lib/agents/task-engine';

const objective = 'مشروع تجريبي لاختبار المخزن الداخلي';

describe('project store (in-memory)', () => {
  it('saves a project with its task records', () => {
    const plan = createProjectPlan(objective);
    const stored = saveProject(plan);

    expect(stored.id).toBe(plan.id);
    expect(stored.tasks).toHaveLength(5);

    // approval-gated tasks start at awaiting_approval
    const statuses = stored.tasks.map(t => t.status);
    expect(statuses).toEqual([
      'pending',
      'pending',
      'awaiting_approval',
      'awaiting_approval',
      'pending'
    ]);

    expect(getProject(plan.id)?.objective).toBe(objective);
    expect(getTasksByProject(plan.id)).toHaveLength(5);
  });

  it('returns undefined for unknown project ids', () => {
    expect(getProject('does-not-exist')).toBeUndefined();
    expect(getTasksByProject('does-not-exist')).toEqual([]);
  });

  it('persists task updates into both the task index and the project', () => {
    const plan = createProjectPlan('مشروع تجريبي آخر للتحقق من التحديث');
    const stored = saveProject(plan);
    const target = stored.tasks.find(t => t.status === 'pending')!;

    const updated = updateTaskStatus(target, 'running');
    updateStoredTask(updated);

    expect(getTask(target.id)?.status).toBe('running');

    const project = getProject(plan.id)!;
    const fromProject = project.tasks.find(t => t.id === target.id)!;
    expect(fromProject.status).toBe('running');
  });

  it('keeps global indexes consistent', () => {
    const before = getAllTasks().length;
    saveProject(createProjectPlan('مشروع تجريبي ثالث للتحقق من الفهارس'));
    expect(getAllTasks().length).toBe(before + 5);
    expect(getAllProjects().length).toBeGreaterThanOrEqual(1);
  });
});
