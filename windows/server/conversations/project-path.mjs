import path from 'node:path';

// Codex may persist a Windows drive or UNC path in extended-length form.
export function projectPath(value) {
  const absolute = path.resolve(value);
  if (process.platform !== 'win32') return absolute;
  if (/^\\\\\?\\UNC\\/i.test(absolute)) return '\\\\' + absolute.slice(8);
  return absolute.replace(/^\\\\\?\\(?=[a-z]:\\)/i, '');
}

export function matchesProjectRoot(roots, cwd) {
  if (!cwd) return false;
  try {
    const key = projectPath(cwd).toLowerCase();
    return roots.some(root => projectPath(root).toLowerCase() === key);
  } catch { return false; }
}
