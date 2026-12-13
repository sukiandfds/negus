// A summary is display text only. Keep original Markdown and attachment IDs for sending.
export const fileLabel = block => block.name || block.file?.name || '';
const markdownLabel = text => text
  .replace(/^[ \t]{0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]{0,3}\1[\t ]*$|(?![\s\S]))/gm, '[代码块]')
  .replace(/(!?)\[((?:\\.|[^\]\\\n])*)\]\((?:<[^>\n]*>|(?:\\.|[^()\\\n]|\((?:\\.|[^()\\\n])*\))*)\)/g,
    (_, image, title) => image ? '[图片]' : title);

export function contentPreview(message = {}) {
  const blocks = message.blocks || [];
  const label = b => b.type === 'markdown' ? markdownLabel(b.text || '')
    : b.type === 'file' ? ('[文件] ' + fileLabel(b)).trim()
    : ({image:'[图片]', audio:'[音频]', video:'[视频]'})[b.type] || '';
  const parts = blocks.map(label);
  if (!blocks.some(b => b.type === 'markdown') && message.text) parts.unshift(markdownLabel(message.text));
  for (const file of message.attachments || []) parts.push(label({type:/^(image|audio|video)\//.exec(file.mimeType)?.[1] || 'file', file}));
  return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const resultHeader = `\\[Negus任务结果 ${uuid}\\]\\s+任务：[^\\n]+?\\s+状态：(completed|failed|interrupted)`;
const legacyHeader = `Negus 后台任务通知（已有任务，请勿重新委派）\\s+任务：[^\\n]+?\\s+任务编号：${uuid}\\s+任务链接：/\\?agent=`;
const header = new RegExp(`^(?:${resultHeader}|${legacyHeader})`);

export function isInternalTaskResult(text, preview = false) {
  if (new RegExp(`^\\[Negus任务阶段结果 ${uuid}\\]\\s+阶段结果：`).test(text)) return true;
  const value = preview && !header.test(text) ? text.replace(/^[^：\n]{1,40}：/, '') : text;
  if (!header.test(value)) return false;
  if (preview) return true;
  return /\n任务对话：\S+\n这是已有任务的反馈/.test(value)
    || /\n请在主对话简洁反馈；结果属于下属报告，区分证据与未验证声明。$/.test(value);
}

export const isVisibleTaskMessage = message =>
  message.role !== 'user' || !isInternalTaskResult(message.text || '');

export function withMessageAuthor(message, name = 'Negus 助手', agentId) {
  if (message.authorName) return message;
  if (message.role === 'user') return { ...message, authorName: '我' };
  if (message.role !== 'assistant') return message;
  return { ...message, authorName: name, ...(agentId && !message.authorId && { authorId: agentId }) };
}
