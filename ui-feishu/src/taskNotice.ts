import type { BodyPreview, SessionMessage } from '../shared/features/conversations/model/types';
import { contentPreview } from "../../windows/server/content-preview.mjs";
const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const resultHeader = `\\[Negus任务结果 ${uuid}\\]\\s+任务：[^\\n]+?\\s+状态：(completed|failed|interrupted)`;
const legacyHeader = `Negus 后台任务通知（已有任务，请勿重新委派）\\s+任务：[^\\n]+?\\s+任务编号：${uuid}\\s+任务链接：/\\?agent=`;
const header = new RegExp(`^(?:${resultHeader}|${legacyHeader})`);

export function isInternalTaskResult(text: string, preview = false): boolean {
  if (new RegExp(`^\\[Negus任务阶段结果 ${uuid}\\]\\s+阶段结果：`).test(text)) return true;
  const value = preview && !header.test(text) ? text.replace(/^[^：\n]{1,40}：/, '') : text;
  if (!header.test(value)) return false;
  if (preview) return true;
  return /\n任务对话：\S+\n这是已有任务的反馈/.test(value)
    || /\n请在主对话简洁反馈；结果属于下属报告，区分证据与未验证声明。$/.test(value);
}

export function isVisibleTaskMessage(message: { role: string; text: string }): boolean {
  return message.role !== 'user' || !isInternalTaskResult(message.text);
}

export function visibleTaskPreview(text?: string): string {
  return text && !isInternalTaskResult(text, true) ? contentPreview({text}) : '';
}

export function latestMessagePreview(messages: SessionMessage[] = []) {
  const last = messages.filter(isVisibleTaskMessage).reduce<SessionMessage | undefined>((latest, message) => !latest || (Date.parse(message.createdAt || '') || 0) >= (Date.parse(latest.createdAt || '') || 0) ? message : latest, undefined);
  if (!last) return undefined;
  const { role, authorId, authorName, displaySourceAgentId } = last;
  return { latestMessageAt: last.createdAt, cachedPreview: { role, authorId, authorName, displaySourceAgentId,
    text: (contentPreview(last) || '[附件]').slice(0, 260) } };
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
