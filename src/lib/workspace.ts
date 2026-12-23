import path from 'node:path';
import fs from 'node:fs/promises';

const ROOT = path.resolve(process.cwd(), 'workspace');
const ALLOWED = new Set(['.html','.css','.js','.jsx','.ts','.tsx','.json','.md','.txt','.svg']);

export function safeWorkspacePath(input: string) {
  if (!input || input.includes('\0') || path.isAbsolute(input)) throw new Error('مسار غير صالح');
  const resolved = path.resolve(ROOT, input);
  if (resolved !== ROOT && !resolved.startsWith(ROOT + path.sep)) throw new Error('الوصول خارج مساحة العمل ممنوع');
  if (!ALLOWED.has(path.extname(resolved).toLowerCase())) throw new Error('امتداد الملف غير مسموح');
  return resolved;
}

export async function listWorkspace() {
  const out: { path: string; size: number }[] = [];
  async function walk(dir: string) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (ALLOWED.has(path.extname(entry.name).toLowerCase())) {
        const stat = await fs.stat(full);
        out.push({ path: path.relative(ROOT, full).split(path.sep).join('/'), size: stat.size });
      }
    }
  }
  await walk(ROOT);
  return out;
}
