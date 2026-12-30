import { describe, expect, it } from 'vitest';
import { GET } from '@/app/api/projects/route';
import { fakeRequest } from './helpers/fake-request';
import { createProjectPlan } from '@/lib/agents/orchestrator';
import { saveProject } from '@/lib/agents/store';

describe('GET /api/projects', () => {
  it('returns the projects list with a count', async () => {
    const project = saveProject(
      createProjectPlan('مشروع اختباري لمسارات المشاريع')
    );

    const res = await GET(fakeRequest({ url: 'http://localhost/api/projects' }));
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(typeof body.count).toBe('number');
    expect(body.projects.map((p: { id: string }) => p.id)).toContain(
      project.id
    );
  });

  it('returns a single project by id', async () => {
    const project = saveProject(
      createProjectPlan('مشروع اختباري للبحث بالمعرف')
    );

    const res = await GET(
      fakeRequest({ url: `http://localhost/api/projects?id=${project.id}` })
    );
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.project.id).toBe(project.id);
    expect(body.project.tasks).toHaveLength(5);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await GET(
      fakeRequest({ url: 'http://localhost/api/projects?id=unknown-id' })
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe('المشروع غير موجود.');
  });
});
