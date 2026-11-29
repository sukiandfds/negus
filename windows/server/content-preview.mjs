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
