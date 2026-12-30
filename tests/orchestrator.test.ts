import { describe, expect, it } from 'vitest';
import { createProjectPlan } from '@/lib/agents/orchestrator';
import { AGENTS, getAgent } from '@/lib/agents/registry';

describe('createProjectPlan', () => {
  it('rejects descriptions shorter than 8 characters', () => {
    expect(() => createProjectPlan('قصير')).toThrow();
  });

  it('rejects whitespace-only descriptions', () => {
    expect(() => createProjectPlan('        ')).toThrow();
  });

  it('rejects descriptions longer than 4000 characters', () => {
    expect(() => createProjectPlan('a'.repeat(4001))).toThrow();
  });

  it('builds the fixed 5-task workflow for a valid objective', () => {
    const plan = createProjectPlan('موقع شركة نور بكسل للخدمات الرقمية');

    expect(plan.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
    );
    expect(plan.objective).toBe('موقع شركة نور بكسل للخدمات الرقمية');
    expect(plan.createdAt).toBeTruthy();
    expect(plan.tasks).toHaveLength(5);

    expect(plan.tasks.map(t => t.assignedTo)).toEqual([
      'analyst',
      'researcher',
      'designer',
      'developer',
      'tester'
    ]);
    expect(plan.tasks.map(t => t.requiresApproval)).toEqual([
      false,
      false,
      true,
      true,
      false
    ]);

    const ids = new Set(plan.tasks.map(t => t.id));
    expect(ids.size).toBe(plan.tasks.length);
  });

  it('trims the objective', () => {
    const plan = createProjectPlan('   موقع تجريبي للتدقيق   ');
    expect(plan.objective).toBe('موقع تجريبي للتدقيق');
  });
});

describe('agent registry', () => {
  it('defines the six expected agents', () => {
    expect(AGENTS.map(a => a.id)).toEqual([
      'manager',
      'researcher',
      'analyst',
      'designer',
      'developer',
      'tester'
    ]);
  });

  it('every agent has a name, description and capabilities', () => {
    for (const agent of AGENTS) {
      expect(agent.name).toBeTruthy();
      expect(agent.description).toBeTruthy();
      expect(agent.capabilities.length).toBeGreaterThan(0);
    }
  });

  it('getAgent returns the agent and undefined for unknown roles', () => {
    expect(getAgent('developer')?.name).toBe('NOOR DEVELOPER');
    // @ts-expect-error intentional misuse for the test
    expect(getAgent('unknown-role')).toBeUndefined();
  });
});
