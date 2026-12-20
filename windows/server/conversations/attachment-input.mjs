import { chatPluginAttachment } from '../chat-plugin-attachments.mjs';

export const inputFromAttachments = async (text, attachments = [], { pluginActor } = {}) => {
  const files = attachments.filter((attachment) =>
    attachment.name && attachment.path
      && !String(attachment.mimeType || "").startsWith("image/")
      && !String(attachment.mimeType || "").startsWith("audio/"));
  const pluginFiles = pluginActor ? attachments.filter(file => String(file.mimeType || "").startsWith("image/"))
    .map((file, index) => ({ index, handle: chatPluginAttachment(file, pluginActor) }))
    .filter(file => file.handle) : [];
  const prompt = files.length || pluginFiles.length
    ? [
        "# Files mentioned by the user:",
        "",
        ...files.map((attachment) => `## ${attachment.name}: ${attachment.path}`),
        ...(pluginFiles.length ? ["## Negus 本机插件附件（按图片顺序）",
          ...pluginFiles.map(file => `- 图 ${file.index + 1}：file=${file.handle}`)] : []),
        "",
        "## My request for Codex:",
        "",
        text,
      ].join("\n")
    : text;
  const input = [];
  if (prompt) input.push({ type: "text", text: prompt, text_elements: [] });
  for (const attachment of attachments) {
    if (String(attachment.mimeType || "").startsWith("image/")) {
      input.push({ type: "localImage", path: attachment.path });
    } else if (String(attachment.mimeType || "").startsWith("audio/")) {
      input.push({ type: "localAudio", path: attachment.path });
    }
  }
  return input;
};
