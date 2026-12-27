import { presentConversationMessage } from "../media/heartbeat-text.mjs";

export const canSend = target => target && !target.archived && !target.nativeSubagent
  && target.role !== 'project';

export function forwardableMessage(message) {
  const shown = presentConversationMessage(message).message;
  const text = shown.blocks?.length
    ? shown.blocks.filter(block => block.type === "markdown").map(block => block.text).join("\n")
    : shown.text;
  return {
    text,
    hasAttachments: Boolean(shown.blocks?.some(block => ["image", "audio", "video", "file"].includes(block.type))),
  };
}

export function formatForwardText(source, messages) {
  return [`来源：${source}`, ...messages.map(({authorName, createdAt, text}) => [
    [authorName || "成员", createdAt].filter(Boolean).join(" · "), text,
  ].join("\n"))].join("\n\n");
}

export function composeForwardedMessages(source, items, selected) {
  const messages = items.filter(item => selected.has(item.id)).map(({ message }) => ({
    authorName: message.authorName || (message.role === "user" ? "我" : "助手"),
    createdAt: message.createdAt,
    ...forwardableMessage(message),
  })).filter(item => item.text.trim());
  return {
    text: messages.length ? formatForwardText(source, messages) : "",
    hasAttachments: messages.some(item => item.hasAttachments),
  };
}

export function groupForwardText(name, messages) {
  if (!messages.length || messages.some(message => !message || message.type === 'system' || !message.text.trim()))
    throw Object.assign(Error('选中的消息已变化或没有可转发文字'), { statusCode: 409 });
  return formatForwardText(name, messages);
}
