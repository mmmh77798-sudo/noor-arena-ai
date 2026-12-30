export type AgentRole =
  | 'manager'
  | 'researcher'
  | 'analyst'
  | 'designer'
  | 'developer'
  | 'tester';

export type TaskStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed'
  | 'awaiting_approval';

export interface Agent {
  id: AgentRole;
  name: string;
  description: string;
  capabilities: string[];
}

export interface AgentTask {
  id: string;
  title: string;
  description: string;
  assignedTo: AgentRole;
  status: TaskStatus;
  requiresApproval: boolean;
}

export interface ProjectPlan {
  id: string;
  objective: string;
  tasks: AgentTask[];
  createdAt: string;
}
