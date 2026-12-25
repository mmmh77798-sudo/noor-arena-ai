import { randomUUID } from 'node:crypto';
import { AgentRole, AgentTask, ProjectPlan } from './types';

export function createProjectPlan(prompt: string): ProjectPlan {
  const objective = prompt.trim();

  if (objective.length < 8) {
    throw new Error('يرجى كتابة وصف واضح للمشروع.');
  }

  if (objective.length > 4000) {
    throw new Error('وصف المشروع يتجاوز الحد المسموح.');
  }

  const workflow: {
    title: string;
    description: string;
    assignedTo: AgentRole;
    requiresApproval: boolean;
  }[] = [
    {
      title: 'تحليل المتطلبات',
      description: 'تحليل هدف المشروع وتحديد احتياجاته.',
      assignedTo: 'analyst',
      requiresApproval: false
    },
    {
      title: 'البحث وجمع المعلومات',
      description: 'تحديد المعلومات والمراجع اللازمة للمشروع.',
      assignedTo: 'researcher',
      requiresApproval: false
    },
    {
      title: 'تصميم الواجهات',
      description: 'إعداد تصور للواجهات وتجربة المستخدم.',
      assignedTo: 'designer',
      requiresApproval: true
    },
    {
      title: 'تطوير المشروع',
      description: 'إنشاء ملفات المشروع وتنفيذ المتطلبات المعتمدة.',
      assignedTo: 'developer',
      requiresApproval: true
    },
    {
      title: 'اختبار الجودة',
      description: 'مراجعة الملفات واكتشاف الأخطاء.',
      assignedTo: 'tester',
      requiresApproval: false
    }
  ];

  const tasks: AgentTask[] = workflow.map((task, index) => ({
    id: randomUUID(),
    ...task,
    status: 'pending',
  }));

  return {
    id: randomUUID(),
    objective,
    tasks,
    createdAt: new Date().toISOString()
  };
}
