import path from "node:path";
import { markImageModelError } from "./image-model-error.mjs";

const imageFields = new Set(["b64_json", "base64", "base64_json", "url", "image_url", "image"]);
const containerFields = new Set(["data", "images", "output", "result", "image"]);

const fastFields = new Set(["url", "image_url", "imageUrl", "b64_json"]);

function* imageSources(value, mode, field = "", parent = {}) {
  const fast = mode === "fast";
  if (typeof value === "string") {
    if (!fast && imageFields.has(field)) yield { source: value };
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) yield* imageSources(item, mode, field, parent);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (fast && typeof child === "string" && fastFields.has(key)) {
      yield { source: child, value, parent };
    } else if (fast || imageFields.has(key) || containerFields.has(key) || (mode === "stream" && key === "response")) {
      yield* imageSources(child, mode, key, value);
    }
  }
}

export const collectImageSources = (body) => Array.from(imageSources(body, "save"), item => item.source);

const hasImageSource = (body, mode) => {
  for (const { source } of imageSources(body, mode)) {
    if (mode === "fast" || source.trim()) return true;
  }
  return false;
};

const dimensionsFromDataUrl = (url) => {
  if (!url.startsWith("data:image/png")) return {};
  try {
    const comma = url.indexOf(",");
    const bytes = Buffer.from(url.slice(comma + 1), "base64");
    if (bytes.length >= 24 && bytes.toString("ascii", 1, 4) === "PNG") return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  } catch {}
  return {};
};

export const outputFromBody = (body) => {
  const found = new Map();
  for (const { source: url, value, parent } of imageSources(body, "fast")) {
    const normalized = url.startsWith("data:image/") || /^https?:\/\//u.test(url) ? url : `data:image/png;base64,${url}`;
    found.set(normalized, {
      url: normalized,
      mimeType: value.mimeType || parent.mimeType || (normalized.startsWith("data:image/") ? normalized.slice(5, normalized.indexOf(";")) : "image/png"),
      width: value.width || parent.width || dimensionsFromDataUrl(normalized).width,
      height: value.height || parent.height || dimensionsFromDataUrl(normalized).height,
    });
  }
  return [...found.values()];
};

const mimeByExtension = new Map([
  [".avif", "image/avif"],
  [".gif", "image/gif"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"], // Prefer .jpg when mapping back to a file extension.
  [".png", "image/png"],
  [".webp", "image/webp"],
]);
const extensionByMime = new Map(Array.from(mimeByExtension, ([ext, mime]) => [mime, ext]));
export const mimeFromPath = (filePath) => mimeByExtension.get(path.extname(filePath).toLowerCase()) || "application/octet-stream";
export const extensionFromMime = (mime) => extensionByMime.get(mime) || "";

const providerError = (provider, status, body) => {
  const code = body?.error?.code || body?.code || "";
  const message = body?.error?.message || body?.message || `HTTP ${status}`;
  const error = new Error(`${provider} image request failed (${status}${code ? `, ${code}` : ""}): ${message}`);
  error.providerStatus = status;
  error.providerCode = code;
  error.stage = "provider";
  error.submissionState = "rejected";
  return markImageModelError(error, code, message);
};

const tryParseJson = (text) => {
  try {
    return { value: JSON.parse(text), complete: true };
  } catch {
    return { value: null, complete: false };
  }
};

const parseJson = (text) => {
  if (!text.trim()) return {};
  const parsed = tryParseJson(text);
  return parsed.complete ? parsed.value : { message: text.slice(0, 1200) };
};

const readJsonBody = async (response) => {
  if (!response.body) return parseJson(await response.text());
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const trimmed = buffer.trim();
      if (trimmed.endsWith("}") || trimmed.endsWith("]")) {
        const parsed = tryParseJson(trimmed);
        if (parsed.complete) return parsed.value;
      }
      if (done) return parseJson(buffer);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
};

const streamError = (payload) => {
  const status = String(payload?.status || payload?.data?.status || "").toLowerCase();
  const type = String(payload?.type || "").toLowerCase();
  if (!payload?.error && !["failed", "error"].includes(status) && !type.includes("error")) return null;
  return payload?.error?.message || payload?.message || "HappyEvering image stream failed";
};

const parseSseFrame = (frame, fast) => {
  const lines = frame.split(/\r?\n/u);
  const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim() || "";
  const data = lines
    .filter((line) => line.startsWith("data:"))
    .map((line) => fast ? line.slice(5).trim() : line.slice(5).trimStart())
    .join("\n");
  if (!data || data === "[DONE]") return null;
  return { event, payload: fast ? JSON.parse(data) : parseJson(data) };
};

const readImageStream = async (response, provider) => {
  const fast = provider === "Fast";
  let final = null;
  if (!response.body) throw new Error(`${provider} image stream returned no response body`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const frames = buffer.split(/\r?\n\r?\n/u);
      buffer = frames.pop() || "";
      if (!fast && done && buffer.trim()) frames.push(buffer);
      for (const frame of frames) {
        const parsed = parseSseFrame(frame, fast);
        if (!parsed) continue;
        const { payload, event } = parsed;
        if (fast) {
          if (payload?.error) throw markImageModelError(new Error(payload.error.message || "Fast image stream failed"), payload.error.code, payload.error.message);
          if (payload?.url || hasImageSource(payload, "fast") || payload?.type === "image_generation.completed") final = payload;
          continue;
        }
        const message = streamError(payload);
        if (message) throw markImageModelError(new Error(message), payload?.error?.code, message);
        const eventType = `${event} ${payload?.type || ""}`;
        if (!/partial|progress/iu.test(eventType) && hasImageSource(payload, "stream")) return payload;
      }
      if (done) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (final) return final;
  if (fast) throw new Error("Fast image stream ended without a final URL");
  throw new Error("HappyEvering image stream ended without a final image");
};

export const readImageResponse = async (response, provider) => {
  const fast = provider === "Fast";
  if (!fast && response.status === 202) {
    const body = await readJsonBody(response);
    throw new Error(`HappyEvering returned an unexpected asynchronous task (${body?.id || body?.task_id || "no task ID"})`);
  }
  // Fast accepts SSE before checking HTTP status. HappyEvering reads HTTP errors as JSON.
  if ((fast || response.ok) && response.headers.get("content-type")?.toLowerCase().includes("text/event-stream")) {
    return readImageStream(response, provider);
  }
  const body = fast ? await response.json().catch(() => ({})) : await readJsonBody(response);
  if (!response.ok) throw providerError(provider, response.status, body);
  return body;
};
