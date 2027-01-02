import { stripSender } from '../execution/message-sender.mjs';
import { noticeAuthor } from '../execution/progress-notice.mjs';
import { contentPreview } from "./content-preview.mjs";
import { cleanUserAttachmentEnvelope, cleanStoredUserAttachments } from "./user-attachment-envelope.mjs";
import { submissionIdOf } from "./message-identity.mjs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  markdownImagePattern, mediaBlock, blockId, registerMarkdownMedia, mediaTypes, valueFrom,
  isMediaToolCall, toolImageBlocks, structuredContentFrom,
} from "../media/content-media.mjs";

const textFromContent = (value) => {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(textFromContent).filter(Boolean).join("\n");
  if (!value || typeof value !== "object") return "";
  if (typeof value.text === "string") return value.text;
  if (typeof value.message === "string") return value.message;
  return textFromContent(value.content);
};

export const textFromItem = (item) => item?.type === "agentMessage"
  ? String(item.text || "")
  : textFromContent(item?.type === "userMessage" ? stripSender(item.content, submissionIdOf(item)) : item?.content);

const UI_DIRECTIVES = [
  /<options>[\s\S]*?<\/options>/giu,
  /<oai-mem-citation>[\s\S]*?<\/oai-mem-citation>/giu,
];

const generatedFileDirective = /^\s*::file\{path=(?:"((?:\\.|[^"\\])*)"|'([^']+)')\}\s*$/iu;

const nextFence = (line, fence) => {
  const match = /^\s*(`{3,}|~{3,})/u.exec(line);
  if (!match) return fence;
  if (!fence) return { marker: match[1][0], length: match[1].length };
  return fence.marker === match[1][0] && match[1].length >= fence.length ? null : fence;
};

function filterDirectives(value, keep) {
  const text = String(value || "");
  if (!text.includes("::")) return text;
  let fence = null;
  return text.split("\n").filter(line => {
    const inside = fence;
    fence = nextFence(line, fence);
    return inside || fence || keep(line);
  }).join("\n");
}

const stripCodexDirectives = value => filterDirectives(value,
  line => generatedFileDirective.test(line) || !/^\s*::[a-z][a-z0-9-]*\{.*\}\s*$/iu.test(line));

export const generatedFilesFromText = (value, registerMedia, delivery) => {
  const files = new Map();
  const text = filterDirectives(value, line => {
    const match = generatedFileDirective.exec(line);
    if (!match) return true;
    let source = match[2] || match[1] || "";
    if (match[1]) {
      try { source = JSON.parse(`"${match[1]}"`); } catch {}
    }
    if (!/^(?:\/|[A-Za-z]:[\\/]|file:)/u.test(source)) return true;
    if (source.startsWith("file:")) {
      try { source = fileURLToPath(source); } catch { return true; }
    }
    const media = registerMedia(source, { delivery });
    if (media?.url && !files.has(media.url)) files.set(media.url, media);
    return false;
  }).replace(/\n{3,}/gu, "\n\n").trim();
  return { text, files: [...files.values()] };
};

const contentKeys = ["content", "message", "text", "input_text", "output_text"];
const assistantBlocksFromContent = (value, registerMedia, delivery) => {
  const files = new Map();
  const clean = (item) => {
    if (typeof item === "string") {
      const parsed = generatedFilesFromText(item, registerMedia, delivery);
      for (const file of parsed.files) if (!files.has(file.url)) files.set(file.url, file);
      return parsed.text;
    }
    if (Array.isArray(item)) return item.map(clean);
    if (item && typeof item === "object") {
      for (const key of contentKeys) {
        if (key in item) return { ...item, [key]: clean(item[key]) };
      }
    }
    return item;
  };
  return [
    ...blocksFromContent(clean(value), registerMedia),
    ...[...files.values()].map((file) => ({
      id: blockId("file", file.url),
      type: "file",
      source: file.url,
      name: file.name || path.basename(file.path || "file"),
      file,
    })),
  ];
};

const optionBlocksFrom = (value) => {
  const text = String(value || "");
  const blocks = [];
  for (const group of text.matchAll(/<options>([\s\S]*?)<\/options>/giu)) {
    const options = [...group[1].matchAll(/<option>([\s\S]*?)<\/option>/giu)]
      .map((match) => cleanText(match[1]))
      .filter(Boolean);
    if (options.length) blocks.push({ id: blockId("options", options.join("\n")), type: "options", options });
  }
  return blocks;
};

const cleanText = (value) => {
  let text = String(value || "").replace(/\r\n/g, "\n");
  for (const pattern of UI_DIRECTIVES) text = text.replace(pattern, "");
  return stripCodexDirectives(text).trim();
};

export const blocksFromContent = (value, registerMedia, depth = 0) => {
  if (depth > 6 || value === null || value === undefined) return [];
  if (typeof value === "string") {
    // Keep only files resolved by the same local registration that produced the rendered URL.
    const inlineFiles = new Map();
    const text = registerMarkdownMedia(cleanText(value), source => {
      const file = registerMedia(source);
      if (file?.id) inlineFiles.set(file.id, file);
      return file;
    });
    const blocks = text ? [{ id: blockId("markdown", text), type: "markdown", text,
      ...(inlineFiles.size && {inlineFiles:[...inlineFiles.values()]}) }] : [];
    return [...blocks, ...optionBlocksFrom(value)];
  }
  if (Array.isArray(value)) return value.flatMap((item) => blocksFromContent(item, registerMedia, depth + 1));
  if (typeof value !== "object") return [];

  const rawType = String(value.type || value.kind || "").replace(/[_-]/g, "").toLowerCase();
  if (["text", "inputtext", "outputtext"].includes(rawType)) {
    return blocksFromContent(value.text || value.input_text || value.output_text, registerMedia, depth + 1);
  }
  const mediaType = mediaTypes.get(rawType);
  if (mediaType) {
    const source = valueFrom(value, [mediaType + "_url", mediaType + "Url", "url", "path", "source"]);
    const extra = mediaType === "image" ? { alt: value.alt || path.basename(source || "image") }
      : mediaType === "file" ? { name: value.name || path.basename(source || "file") } : {};
    const block = mediaBlock(mediaType, source, registerMedia, extra);
    return block ? [block] : [];
  }

  for (const key of contentKeys) {
    if (key in value) {
      const blocks = blocksFromContent(value[key], registerMedia, depth + 1);
      if (blocks.length) return blocks;
    }
  }
  return [];
};

const visibleText = (blocks) => blocks
  .filter((block) => block.type === "markdown")
  .map((block) => block.text)
  .filter(Boolean)
  .join("\n")
  .trim();

// Normalize attachment context before Markdown parsing: document text must not
// become user prose (or produce inline images/options in the conversation).
const userBlocksFromContent = (content, registerMedia) => {
  const files = [];
  const names = new Set();
  const collect = (value) => {
    if (Array.isArray(value)) return value.forEach(collect);
    if (value && typeof value === "object") {
      if (mediaTypes.get(String(value.type || "").replace(/[_-]/g, "").toLowerCase()) === "file") {
        if (value.name && blocksFromContent(value, registerMedia).length) names.add(value.name);
      }
      if (typeof value.text === "string") collect(value.text);
      return;
    }
    if (typeof value !== "string" || !value.startsWith("# Files mentioned by the user:")) return;
    const marker = /^## My request(?: for Codex)?:\s*$/mu.exec(value);
    if (!marker) return;
    for (const match of value.slice(0, marker.index).matchAll(/^## (.+?): (.+)$/gmu)) {
      const block = mediaBlock("file", match[2].trim(), registerMedia, { name: match[1] });
      if (block) { names.add(match[1]); files.push(block); }
    }
  };
  const clean = (value) => {
    if (Array.isArray(value)) return value.map(clean);
    if (value && typeof value === "object") {
      if (["text", "input_text", "inputText"].includes(value.type)) return { ...value, text: clean(value.text || value.input_text || "") };
      return value;
    }
    if (typeof value !== "string") return value;
    let text = value.trimEnd();
    // Only remove complete trailing envelopes paired with a real file reference.
    // A bare marker in ordinary prose is not evidence of an uploaded document.
    while (text.endsWith("\n[附件正文结束]")) {
      let start = -1;
      for (const name of names) {
        const index = text.indexOf(`[附件正文：${name}]\n`);
        if (index >= 0 && (index === 0 || text[index - 1] === "\n")) start = start < 0 ? index : Math.min(start, index);
      }
      if (start < 0) break;
      text = text.slice(0, start).trimEnd();
    }
    return text;
  };
  collect(content);
  const blocks = cleanUserAttachmentEnvelope(blocksFromContent(clean(content), registerMedia));
  const sources = new Set(blocks.filter((block) => block.type === "file").map((block) => block.source));
  return [...blocks, ...files.filter((block) => !sources.has(block.source) && sources.add(block.source))];
};

const typedInputs = (value, type) => {
  const items = Array.isArray(value) ? value : value ? [value] : [];
  return items.map((item) => typeof item === "string" ? { type, path: item } : item);
};

export const messageFromItem = (item, registerMedia, turnId) => {
  const payload = item?.payload;
  let role = "";
  let content;

  // Native history items, never model input/output, determine the visible conversation.
  if (item?.negusCopy && Array.isArray(item.negusCopy.blocks)) {
    const { text, blocks, authorName, authorId, displaySourceAgentId, modelSwitch } = item.negusCopy;
    return cleanStoredUserAttachments({ id: payload.id, itemId: payload.id, role: payload.role, text, blocks, authorName, authorId, displaySourceAgentId, modelSwitch, phase: payload.phase });
  }
  if (item?.type !== "event_msg") return null;
  if (payload?.type === "item_completed") {
    const native = payload.item;
    if (!native?.type) return null;
    const message = messageFromThreadItem({ ...native, type: native.type[0].toLowerCase() + native.type.slice(1),
      text: native.text ?? native.content }, registerMedia, payload.turn_id || turnId);
    return message && { ...message, itemId: native.id, turnId: payload.turn_id };
  }
  if (payload?.type === "user_message") {
    role = "user";
    content = [payload.message ?? payload.content, ...typedInputs(payload.images, "image"),
      ...typedInputs(payload.local_images, "localImage"), ...typedInputs(payload.audio, "audio"), ...typedInputs(payload.files, "file")].filter(Boolean);
  } else if (payload?.type === "agent_message") {
    role = "assistant";
    content = payload.message ?? payload.content;
  } else return null;
  const blocks = role === "user" ? userBlocksFromContent(stripSender(content, submissionIdOf(payload) || submissionIdOf(item)), registerMedia) : assistantBlocksFromContent(content, registerMedia, payload.turn_id || item.turnId || turnId || payload.id || item.id);
  const text = visibleText(blocks);
  if (!blocks.length) return null;
  const itemId = item.id || payload?.id || payload?.client_id || "";
  const idSource = itemId || `${role}:${JSON.stringify(blocks)}`;
  return {
    id: blockId("message", idSource),
    role,
    text,
    blocks,
    ...(role === "assistant" && payload.phase ? { phase: payload.phase } : {}),
    ...(itemId ? { itemId } : {}),
    ...(role === "user" && submissionIdOf(payload) ? { submissionId: submissionIdOf(payload), ...noticeAuthor(submissionIdOf(payload)) } : {}),
    ...(payload.turn_id || item.turnId ? { turnId: payload.turn_id || item.turnId } : {}),
  };
};

export const previewText = (value, limit = 180) => cleanText(value).replace(/\s+/g, " ").slice(0, limit);

export const messagePreview = message => {
  const body = message && contentPreview(message);
  return body ? previewText(`${message.authorName || (message.role === "user" ? "用户" : "助手")}：${body}`, 260) : "";
};

export const dedupeAssistantMediaMessages = (messages, seen = new Set()) => (Array.isArray(messages) ? messages : [])
  .map((message) => {
    if (message?.role !== "assistant" || !Array.isArray(message.blocks)) return message;
    const blocks = message.blocks.flatMap((block) => {
      if (block.type === "image") {
        const source = String(block.source || "");
        if (!source || seen.has(source)) return [];
        seen.add(source);
        return [block];
      }
      if (block.type !== "markdown") return [block];
      const text = String(block.text || "").replace(markdownImagePattern, (match, _alt, rawSource) => {
        const source = rawSource.trim().replace(/^<|>$/gu, "");
        if (!source || seen.has(source)) return "";
        seen.add(source);
        return match;
      }).trim();
      return text ? [{ ...block, id: blockId("markdown", text), text }] : [];
    });
    if (!blocks.length) return null;
    return { ...message, blocks, text: visibleText(blocks) };
  })
  .filter(Boolean);

export const messageFromThreadItem = (item, registerMedia, turnId) => {
  if (item?.type === "userMessage") {
    const blocks = userBlocksFromContent(stripSender(item.content, submissionIdOf(item)), registerMedia);
    const text = visibleText(blocks);
    if (!blocks.length) return null;
    const submissionId = submissionIdOf(item);
    return {
      id: item.id || blockId("message", JSON.stringify(blocks)),
      role: "user",
      text,
      blocks,
      ...(submissionId ? { submissionId, ...noticeAuthor(submissionId) } : {}),
    };
  }
  if (item?.type === "agentMessage") {
    if (item.phase && !["final_answer", "commentary"].includes(item.phase)) return null;
    const blocks = assistantBlocksFromContent(item.text, registerMedia, turnId || item.turnId || item.id);
    const text = visibleText(blocks);
    return blocks.length ? { id: item.id || blockId("message", item.text), role: "assistant", text, blocks, phase: item.phase } : null;
  }
  if (item?.type === "imageGeneration" && (item.savedPath || item.result)) {
    const content = item.savedPath
      ? { type: "localImage", path: item.savedPath }
      : { type: "image", url: `data:image/png;base64,${item.result}` };
    const blocks = blocksFromContent(content, registerMedia);
    return blocks.length ? { id: item.id || blockId("message", item.savedPath || item.result), role: "assistant", text: "", blocks } : null;
  }
  if (isMediaToolCall(item)) {
    const blocks = toolImageBlocks(item, registerMedia);
    return blocks.length ? {
      id: item.id || blockId("message", JSON.stringify(structuredContentFrom(item))),
      itemId: item.id || "",
      role: "assistant",
      text: "",
      blocks,
    } : null;
  }
  return null;
};
