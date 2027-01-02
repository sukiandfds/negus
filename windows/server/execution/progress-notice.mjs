import { existsSync } from 'node:fs';
import path from 'node:path';

export const noticeDirectory = () => path.join(process.env.NEGUS_INSTALL_ROOT || process.cwd(), 'runtime', 'progress-notices');
export function noticeAuthor(id) {
  if (typeof id !== 'string' || !/^progress:[a-f0-9-]{36}$/.test(id)) return {};
  return existsSync(path.join(noticeDirectory(), id.slice(9)+'.jsonl'))
    ? {authorId:'negus-system', authorName:'系统提示'} : {};
}
