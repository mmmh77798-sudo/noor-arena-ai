import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { safeWorkspacePath } from '@/lib/workspace';

const ROOT = path.resolve(process.cwd(), 'workspace');

describe('safeWorkspacePath', () => {
  it('resolves a valid nested path inside the workspace', () => {
    const resolved = safeWorkspacePath('tests-tmp/note.md');
    expect(resolved).toBe(path.join(ROOT, 'tests-tmp', 'note.md'));
    expect(resolved.startsWith(ROOT + path.sep)).toBe(true);
  });

  it('rejects absolute paths', () => {
    expect(() => safeWorkspacePath('/etc/passwd')).toThrowError(
      'مسار غير صالح'
    );
  });

  it('rejects inputs containing null bytes', () => {
    expect(() => safeWorkspacePath('a\0b.md')).toThrowError(
      'مسار غير صالح'
    );
  });

  it('rejects empty input', () => {
    expect(() => safeWorkspacePath('')).toThrowError();
  });

  it('rejects path traversal outside the workspace root', () => {
    expect(() => safeWorkspacePath('../outside.md')).toThrowError(
      'الوصول خارج مساحة العمل ممنوع'
    );
    expect(() => safeWorkspacePath('../../etc/passwd')).toThrowError(
      'الوصول خارج مساحة العمل ممنوع'
    );
    expect(() =>
      safeWorkspacePath('subdir/../../outside.md')
    ).toThrowError('الوصول خارج مساحة العمل ممنوع');
  });

  it('allows nested paths that stay inside the workspace', () => {
    const resolved = safeWorkspacePath('a/b/c.txt');
    expect(resolved).toBe(path.join(ROOT, 'a', 'b', 'c.txt'));
  });

  it('rejects disallowed extensions', () => {
    expect(() => safeWorkspacePath('evil.env')).toThrowError(
      'امتداد الملف غير مسموح'
    );
    expect(() => safeWorkspacePath('script.sh')).toThrowError(
      'امتداد الملف غير مسموح'
    );
    expect(() => safeWorkspacePath('no-extension')).toThrowError(
      'امتداد الملف غير مسموح'
    );
  });

  it('accepts every whitelisted extension', () => {
    for (const ext of [
      'html', 'css', 'js', 'jsx', 'ts', 'tsx', 'json', 'md', 'txt', 'svg'
    ]) {
      expect(() => safeWorkspacePath(`file.${ext}`)).not.toThrow();
    }
  });

  it('matches extensions case-insensitively', () => {
    expect(() => safeWorkspacePath('README.MD')).not.toThrow();
    expect(() => safeWorkspacePath('PAGE.HTML')).not.toThrow();
  });
});
