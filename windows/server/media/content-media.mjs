import path from "node:path";
import { createHash } from "node:crypto";

export const markdownImagePattern = /!\[([^\]]*)\]\((<[^>]+>|[^)\n]+)\)/gu;

export const blockId = (type, value) => createHash("sha1").update(`${type}:${value}`).digest("hex").slice(0, 16);

export const valueFrom = (object, keys) => {
  for (const key of keys) {
    if (typeof object?.[key] === "string" && object[key]) return object[key];
  }
  return "";
};

const localPathFrom = (value) => {
  if (!value || /^https?:\/\//iu.test(value) || /^data:/iu.test(value)) return "";
  if (value.startsWith("file://")) {
    return decodeURIComponent(new URL(value).pathname.replace(/^\/(?:[A-Za-z]:)/u, (match) => match.slice(1)));
  }
  return /^\/[A-Za-z]:[\\/]/u.test(value) ? value.slice(1) : value;
};

export const registerMarkdownMedia = (text, registerMedia) => text.replace(markdownImagePattern, (match, alt, rawSource) => {
  const source = rawSource.trim().replace(/^<|>$/gu, "");
  const localPath = localPathFrom(source);
  if (!localPath) return match;
  const media = registerMedia(localPath);
  return media ? `![${alt}](${media.url})` : match;
});

export const mediaBlock = (type, source, registerMedia, extra = {}) => {
  if (!source) return null;
  const localPath = localPathFrom(source);
  if (localPath) {
    const media = registerMedia(localPath);
    return media ? { id: blockId(type, localPath), type, source: media.url, ...extra, file: media } : null;
  }
  return { id: blockId(type, source), type, source, ...extra };
};

export const structuredContentFrom = (item) => {
  const value = item?.result?.structuredContent;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

const mediaToolServer = item => String(item?.server || "").replace(/-/gu, "_");
export const isMediaToolCall = item => item?.type === "mcpToolCall"
  && (["negus_image", "negus_plugins"].includes(mediaToolServer(item))
    || (mediaToolServer(item) === "negus" && ["chat_image", "generate_image", "edit_image", "image_border"].includes(item.tool)));

export const toolImageBlocks = (item, registerMedia) => {
  if (!isMediaToolCall(item) || item.status !== "completed" || item.result?.isError) return [];
  const result = structuredContentFrom(item);
  if (mediaToolServer(item) === "negus_plugins" || item.tool === "image_border") {
    const { file: id, url, name, mimeType, width, height } = result || {};
    if (typeof id !== "string" || !/^[a-f0-9]{32}$/u.test(id)
        || !["image/jpeg", "image/png"].includes(mimeType)
        || !Number.isSafeInteger(width) || width < 1 || !Number.isSafeInteger(height) || height < 1
        || (url !== `/api/media/${id}` && url !== `/api/media/${id}?w=${width}&h=${height}`)) return [];
    const file = { id, url, name, mimeType, width, height };
    return [{ id: blockId("image", url), type: "image", source: url, alt: name, file, width, height }];
  }
  const outputs = result?.outputs;
  if (!Array.isArray(outputs)) return [];
  return outputs.flatMap((output) => {
    const source = output?.file && output.path || output?.url || output?.path;
    const block = mediaBlock("image", source, registerMedia, {
      alt: path.basename(String(source || "generated-image")),
      ...(Number.isSafeInteger(output?.width) ? { width: output.width } : {}),
      ...(Number.isSafeInteger(output?.height) ? { height: output.height } : {}),
    });
    return block ? [block] : [];
  });
};

export const mediaTypes = new Map([
  ["image", "image"], ["inputimage", "image"], ["localimage", "image"], ["imageview", "image"],
  ["audio", "audio"], ["inputaudio", "audio"], ["localaudio", "audio"],
  ["video", "video"], ["inputvideo", "video"], ["localvideo", "video"],
  ["file", "file"], ["attachment", "file"], ["inputfile", "file"], ["mention", "file"],
]);
