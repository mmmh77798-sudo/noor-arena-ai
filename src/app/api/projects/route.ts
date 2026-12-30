import { NextResponse } from 'next/server';
import { getAllProjects, getProject } from '@/lib/agents/store';
import { NextRequest } from 'next/server';
import { internalErrorResponse } from '@/lib/api-utils';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('id');

    if (id) {
      const project = getProject(id);

      if (!project) {
        return NextResponse.json(
          { error: 'المشروع غير موجود.' },
          { status: 404 }
        );
      }

      return NextResponse.json({ project });
    }

    const projects = getAllProjects();

    return NextResponse.json({
      projects,
      count: projects.length
    });
  } catch (error) {
    return internalErrorResponse('projects:list', error);
  }
}
