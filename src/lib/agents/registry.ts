import { Agent, AgentRole } from './types';

export const AGENTS: Agent[] = [
  {
    id: 'manager',
    name: 'NOOR ORCHESTRATOR',
    description: 'المدير الرئيسي وتنسيق أعمال الوكلاء',
    capabilities: ['تنظيم المهام', 'توزيع العمل', 'متابعة النتائج']
  },
  {
    id: 'researcher',
    name: 'NOOR RESEARCHER',
    description: 'وكيل البحث وجمع المعلومات',
    capabilities: ['البحث', 'جمع المعلومات', 'تلخيص المصادر']
  },
  {
    id: 'analyst',
    name: 'NOOR ANALYST',
    description: 'وكيل تحليل المتطلبات',
    capabilities: ['تحليل المشاريع', 'تحديد المتطلبات', 'التخطيط']
  },
  {
    id: 'designer',
    name: 'NOOR DESIGNER',
    description: 'وكيل تصميم الواجهات',
    capabilities: ['تصميم الواجهات', 'تجربة المستخدم', 'التصميم المتجاوب']
  },
  {
    id: 'developer',
    name: 'NOOR DEVELOPER',
    description: 'وكيل البرمجة وتطوير التطبيقات',
    capabilities: ['كتابة الأكواد', 'إنشاء الملفات', 'تطوير التطبيقات']
  },
  {
    id: 'tester',
    name: 'NOOR TESTER',
    description: 'وكيل الاختبار ومراجعة الجودة',
    capabilities: ['مراجعة الأكواد', 'اكتشاف الأخطاء', 'اختبارات الجودة']
  }
];

export function getAgent(role: AgentRole) {
  return AGENTS.find(agent => agent.id === role);
}
