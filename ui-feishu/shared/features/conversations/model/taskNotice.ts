import type { BodyPreview } from './types';
import { contentPreview, isInternalTaskResult } from '../../../../../windows/server/conversations/content-preview.mjs';

export function visibleTaskPreview(text?: string): string {
  return text && !isInternalTaskResult(text, true) ? contentPreview({text}) : '';
}

export function formatBodyPreview(preview: BodyPreview | string | undefined, employees: ReadonlyMap<string, string>, executor?: string, main = false) {
  if (!preview || typeof preview === 'string') return preview; // Legacy text has no separate author identity.
  const { role, authorName, text } = preview;
  const explicitId = preview.authorId || preview.displaySourceAgentId;
  const generic = !authorName || authorName === '助手';
  const employeeId = explicitId || (role === 'assistant' && (generic || authorName === employees.get(executor || '')) ? executor : undefined);
  const name = employees.get(employeeId || '') || authorName;
  const own = role === 'user' && (!explicitId || explicitId === 'user') && (!name || name === '用户' || name === '我');
  const prefix = main && executor && employeeId === executor ? '' : (own ? '我' : name || (role === 'user' ? '用户' : '助手')) + '：';
  return (prefix + text).slice(0, 260);
}
