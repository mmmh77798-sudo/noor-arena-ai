import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/workspace/route';
import { fakeRequest } from './helpers/fake-request';

const TMP_DIR = path.join(process.cwd(), 'workspace', 'vitest-tmp');
const TMP_FILE = 'vitest-tmp/sample.txt';

afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(TMP_DIR, { recursive: true, force: true });
});

describe('workspace API — disabled by default', () => {
  it('rejects GET with 403 when WORKSPACE_ENABLED is not true', async () => {
    vi.stubEnv('WORKSPACE_ENABLED', '');
    const res = await GET(fakeRequest({ url: 'http://localhost/api/workspace' }));
    expect(res.status).toBe(403);
  });

  it('rejects POST with 403 when WORKSPACE_ENABLED is not true', async () => {
    vi.stubEnv('WORKSPACE_ENABLED', '');
    const res = await POST(
      fakeRequest({ body: { path: 'a.txt', content: 'x' } })
    );
    expect(res.status).toBe(403);
  });
});

describe('workspace API — enabled', () => {
  it('roundtrips a file write and read', async () => {
    vi.stubEnv('WORKSPACE_ENABLED', 'true');

    const write = await POST(
      fakeRequest({ body: { path: TMP_FILE, content: 'مرحباً بالاختبار' } })
    );
    expect(write.status).toBe(200);

    const read = await GET(
      fakeRequest({ url: `http://localhost/api/workspace?file=${encodeURIComponent(TMP_FILE)}` })
    );
    expect(read.status).toBe(200);
    const body = await read.json();
    expect(body.content).toBe('مرحباً بالاختبار');

    const list = await GET(fakeRequest({ url: 'http://localhost/api/workspace' }));
    const listBody = await list.json();
    expect(
      listBody.files.map((f: { path: string }) => f.path)
    ).toContain(TMP_FILE);
  });

  it('rejects path traversal with 400', async () => {
    vi.stubEnv('WORKSPACE_ENABLED', 'true');
    const res = await POST(
      fakeRequest({ body: { path: '../../etc/evil.txt', content: 'x' } })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('الوصول خارج مساحة العمل ممنوع');
  });

  it('rejects absolute paths with 400', async () => {
    vi.stubEnv('WORKSPACE_ENABLED', 'true');
    const res = await POST(
      fakeRequest({ body: { path: '/etc/evil.txt', content: 'x' } })
    );
    expect(res.status).toBe(400);
  });

  it('rejects disallowed extensions with 400', async () => {
    vi.stubEnv('WORKSPACE_ENABLED', 'true');
    const res = await POST(
      fakeRequest({ body: { path: 'evil.env', content: 'x' } })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('امتداد الملف غير مسموح');
  });

  it('rejects oversized content with 400', async () => {
    vi.stubEnv('WORKSPACE_ENABLED', 'true');
    const res = await POST(
      fakeRequest({ body: { path: 'big.txt', content: 'a'.repeat(200_001) } })
    );
    expect(res.status).toBe(400);
  });

  it('rejects oversized bodies with 413', async () => {
    vi.stubEnv('WORKSPACE_ENABLED', 'true');
    const res = await POST(
      fakeRequest({
        body: { path: 'a.txt', content: 'x' },
        contentLength: 10_000_000
      })
    );
    expect(res.status).toBe(413);
  });

  it('returns 400 for malformed JSON with a safe message', async () => {
    vi.stubEnv('WORKSPACE_ENABLED', 'true');
    const res = await POST(fakeRequest({ body: '{ broken json' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('JSON');
  });

  it('does not leak internal error details for missing files', async () => {
    vi.stubEnv('WORKSPACE_ENABLED', 'true');
    const res = await GET(
      fakeRequest({ url: 'http://localhost/api/workspace?file=no-such-file.txt' })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('تعذر قراءة الملف.');
    expect(JSON.stringify(body)).not.toContain(process.cwd());
    expect(JSON.stringify(body)).not.toContain('ENOENT');
  });
});
