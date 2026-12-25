import { ProjectPlan } from './types';
import {
  createTaskRecords,
  TaskRecord
} from './task-engine';

export interface StoredProject extends ProjectPlan {
  tasks: TaskRecord[];
}

const projects = new Map<string, StoredProject>();
const tasks = new Map<string, TaskRecord>();

export function saveProject(project: ProjectPlan): StoredProject {
  const records = createTaskRecords(project.tasks);

  const stored: StoredProject = {
    ...project,
    tasks: records
  };

  projects.set(project.id, stored);

  for (const task of records) {
    tasks.set(task.id, task);
  }

  return stored;
}

export function getProject(id: string) {
  return projects.get(id);
}

export function getAllProjects() {
  return Array.from(projects.values());
}

export function getTask(id: string) {
  return tasks.get(id);
}

export function getAllTasks() {
  return Array.from(tasks.values());
}

export function updateStoredTask(task: TaskRecord) {
  tasks.set(task.id, task);

  for (const [id, project] of projects.entries()) {
    const index = project.tasks.findIndex(item => item.id === task.id);

    if (index !== -1) {
      const updatedTasks = [...project.tasks];
      updatedTasks[index] = task;

      projects.set(id, {
        ...project,
        tasks: updatedTasks
      });

      break;
    }
  }

  return task;
}

export function getTasksByProject(projectId: string) {
  const project = projects.get(projectId);
  return project ? project.tasks : [];
}
