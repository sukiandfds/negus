import { maxFiles, maxUploadBytes } from "./attachment-limits.mjs";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { imageSize } from "image-size";
import { imageSizeFromFile } from "image-size/fromFile";
import { createPreviewMirror } from "./preview-mirror.mjs";
import { createHtmlDelivery } from "./html-delivery.mjs";
import sharp from "sharp";

const mimeTypes = new Map([
  [".png", "image/png"], [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"], [".gif", "image/gif"],
  [".webp", "image/webp"], [".bmp", "image/bmp"], [".svg", "image/svg+xml"], [".avif", "image/avif"],
  [".mp3", "audio/mpeg"], [".wav", "audio/wav"], [".m4a", "audio/mp4"], [".ogg", "audio/ogg"],
  [".mp4", "video/mp4"], [".webm", "video/webm"], [".mov", "video/quicktime"],
  [".pdf", "application/pdf"], [".csv", "text/csv; charset=utf-8"], [".json", "application/json; charset=utf-8"],
  [".txt", "text/plain; charset=utf-8"], [".md", "text/markdown; charset=utf-8"], [".xml", "application/xml; charset=utf-8"],
  [".yaml", "application/yaml; charset=utf-8"], [".yml", "application/yaml; charset=utf-8"],
  [".html", "text/html; charset=utf-8"], [".htm", "text/html; charset=utf-8"],
  [".doc", "application/msword"], [".docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  [".xls", "application/vnd.ms-excel"], [".xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  [".ppt", "application/vnd.ms-powerpoint"], [".pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  [".zip", "application/zip"], [".7z", "application/x-7z-compressed"],
]);

const inlineTypes = /^(?:image|audio|video)\//u;
const maxImageProbeBytes = 25 * 1024 * 1024;
const previewMaxPixels = 320;

const validDimension = (value) => Number.isSafeInteger(value) && value > 0;
const publicMedia = ({ id, name, mimeType, url, width, height, readStatus, readError }) => ({
  id,
  name,
  mimeType,
  url,
  ...(validDimension(width) && validDimension(height) ? { width, height } : {}),
  ...(readStatus ? { readStatus } : {}),
  ...(readError ? { readError } : {}),
});
const normalizeSize = (size) => {
  if (!validDimension(size?.width) || !validDimension(size?.height)) return {};
  const rotated = [5, 6, 7, 8].includes(size.orientation);
  return rotated
    ? { width: size.height, height: size.width }
    : { width: size.width, height: size.height };
};
const normalizeDimensions = (input) => {
  try {
    return normalizeSize(imageSize(input));
  } catch {
    return {};
  }
};
const dimensionsFromFile = async (file) => {
  try {
    return normalizeSize(await imageSizeFromFile(file));
  } catch {
    return {};
  }
};
const imageUrl = (id, dimensions) => validDimension(dimensions.width) && validDimension(dimensions.height)
  ? `/api/media/${id}?w=${dimensions.width}&h=${dimensions.height}`
  : `/api/media/${id}`;
const storedUploadName = (value) => {
  const marker = value.indexOf("__");
  return marker >= 0 ? value.slice(marker + 2) : value;
};
const safeUploadName = (value) => {
  const name = path.basename(String(value || "attachment"))
    .replace(/[<>:"/\\|?*\u0000-\u001f]/gu, "_")
    .trim()
    .slice(-120);
  return name || "attachment";
};

const readUpload = async (request) => {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxUploadBytes) {
      const error = new Error("附件不能超过 20 MB");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  if (!size) {
    const error = new Error("附件内容为空");
    error.statusCode = 400;
    throw error;
  }
  return Buffer.concat(chunks);
};

export const createMediaService = ({ uploadRoot, attachmentContent, cos } = {}) => {
  const htmlDelivery = createHtmlDelivery(uploadRoot && path.dirname(uploadRoot));
  const delivered = (entry, delivery, publish) => {
    const file = publicMedia(entry);
    if (delivery) {
      const htmlPreview = htmlDelivery.preview(entry, delivery, publish);
      if (htmlPreview) file.htmlPreview = htmlPreview;
    }
    return file;
  };
  const entries = new Map();
  const previewJobs = new Map();
  const previewRoot = uploadRoot ? path.join(path.dirname(uploadRoot), "media-previews") : "";

  const createPreview = async (entry, display) => {
    if (!previewRoot || !entry.mimeType.startsWith("image/")) throw new Error("图片预览不可用");
    const original = await fsp.stat(entry.path);
    const version = createHash("sha256").update(`${original.size}:${original.mtimeMs}`).digest("hex").slice(0, 12);
    const limit = display ? 2048 : previewMaxPixels;
    const target = path.join(previewRoot, `${entry.id}-${version}-${limit}.webp`);
    try {
      await fsp.access(target);
      return target;
    } catch {
      // Generate once below.
    }

    const existing = previewJobs.get(target);
    if (existing) return existing;
    const job = (async () => {
      await fsp.mkdir(previewRoot, { recursive: true });
      const temporary = `${target}.${process.pid}.tmp`;
      try {
        const input = sharp(entry.path, { animated: display });
        const info = await input.metadata();
        if (display && info.format === "webp" && info.width <= limit && info.height <= limit) return entry.path;
        await input
          .rotate()
          .resize({ width: limit, height: limit, fit: "inside", withoutEnlargement: true })
          .webp({ quality: display ? 95 : 62, effort: 3 })
          .toFile(temporary);
        await fsp.rename(temporary, target);
        return target;
      } finally {
        await fsp.rm(temporary, { force: true }).catch(() => {});
      }
    })();
    previewJobs.set(target, job);
    try {
      return await job;
    } finally {
      previewJobs.delete(target);
    }
  };

  const mirror = cos?.putPreview && previewRoot ? createPreviewMirror(cos, createPreview) : null;
  const previewLinks = ids => {
    const links = {};
    if (!mirror) return links;
    for (const id of ids) {
      const entry = resolveEntry(id);
      if (!entry?.mimeType.startsWith("image/") || !entry.signature) continue;
      try {
        const stat = fs.statSync(entry.path);
        if (stat.size + ":" + stat.mtimeMs !== entry.signature) continue;
        links[id] = mirror.links(entry);
      } catch { /* Local serving handles missing files. */ }
    }
    return links;
  };

  const identity = (file, overrides = {}) => {
    const resolved = path.resolve(file);
    const id = createHash("sha256").update(resolved.toLowerCase()).digest("hex").slice(0, 32);
    const inferredType = mimeTypes.get(path.extname(resolved).toLowerCase());
    const declaredType = /^[\w.+-]+\/[\w.+-]+(?:;\s*charset=[\w-]+)?$/iu.test(overrides.mimeType || "")
      ? overrides.mimeType
      : "";
    const mimeType = inferredType || declaredType || "application/octet-stream";
    const dimensions = overrides.dimensions || {};
    const url = imageUrl(id, dimensions) + (resolved.endsWith(".preview.webp") && path.dirname(resolved) === uploadRoot
      ? `${dimensions.width && dimensions.height ? "&" : "?"}webpOnly=1` : "");
    return { id, path: resolved, name: overrides.name || path.basename(resolved), mimeType, url, ...dimensions };
  };

  // A history reference remembers only how to locate the source. No filesystem or preview work here.
  const sources = new Map();
  const reference = (file, overrides = {}) => {
    const value = identity(file, overrides);
    sources.set(value.id, value.path);
    return delivered(value, overrides.delivery, false);
  };
  const resolveEntry = id => {
    const source = sources.get(id);
    if (source && !entries.has(id)) register(source);
    return entries.get(id);
  };
  const register = (file, overrides = {}) => {
    const { id, path: resolved, mimeType } = identity(file, overrides);
    let stat = null;
    try {
      stat = fs.statSync(resolved);
    } catch {
      // Missing files remain registered so the normal availability path can handle them.
    }
    const signature = stat?.isFile() ? `${stat.size}:${stat.mtimeMs}` : "";
    const existing = entries.get(id);
    if (existing && existing.signature === signature && existing.mimeType === mimeType) return delivered(existing, overrides.delivery, true);

    let dimensions = overrides.dimensions || {};
    if (!(validDimension(dimensions.width) && validDimension(dimensions.height)) && mimeType.startsWith("image/") && (!stat || stat.size <= maxImageProbeBytes)) {
      const input = overrides.buffer || (() => {
        try {
          return fs.readFileSync(resolved);
        } catch {
          return null;
        }
      })();
      if (input) dimensions = normalizeDimensions(input);
    }
    const value = { ...identity(resolved, { ...overrides, dimensions }), signature };
    entries.set(id, value);
    return delivered(value, overrides.delivery, true);
  };

  const restoreUploads = async () => {
    if (!uploadRoot) return;
    try {
      const files = await fsp.readdir(uploadRoot, { withFileTypes: true });
      await Promise.all(files.filter((file) => file.isFile() && !file.name.startsWith(".upload-")).map(async (file) => {
        const resolved = path.join(uploadRoot, file.name);
        const inferredType = mimeTypes.get(path.extname(resolved).toLowerCase()) || "";
        const dimensions = inferredType.startsWith("image/") ? await dimensionsFromFile(resolved) : {};
        register(resolved, { name: storedUploadName(file.name), dimensions });
      }));
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  };

  const store = async (body, { name, mimeType, digest, signal }) => {
    signal?.throwIfAborted();
    if (!uploadRoot) throw new Error("附件上传服务未配置");
    const displayName = safeUploadName(name);
    await fsp.mkdir(uploadRoot, { recursive: true });
    const contentHash = createHash("sha256").update(body).digest("hex");
    if (digest && digest !== contentHash) throw Object.assign(new Error("附件完整性校验失败，请重新选择文件"), { statusCode: 422 });
    const storedName = `${contentHash}__${displayName}`;
    const file = path.join(uploadRoot, storedName);
    const pending = path.join(uploadRoot, ".upload-" + randomUUID());
    try {
      await fsp.writeFile(pending, body, { flag:"wx",mode:0o600,signal });
      signal?.throwIfAborted();
      try { await fsp.link(pending,file); }
      catch (error) { if (error?.code !== "EEXIST") throw error; }
    } finally { await fsp.rm(pending,{force:true}); }
    const registered = register(file, { name: displayName, mimeType, buffer: body });
    const entry = entries.get(registered.id);
    if (entry && attachmentContent?.inspect) {
      const analysis = await attachmentContent.inspect(entry);
      entry.readStatus = analysis.status;
      entry.readError = analysis.error || "";
    }
    return publicMedia(entry || registered);
  };
  const upload = async (request, metadata) => store(await readUpload(request), metadata);

  const resolveMany = (ids) => [...new Set(Array.isArray(ids) ? ids : [])]
    .slice(0, maxFiles)
    .map((id) => {
      const key = String(id || "");
      const entry = resolveEntry(key);
      const available = Boolean(entry && fs.existsSync(entry.path));
      if (entry && !available) entries.delete(key);
      return available ? entry : null;
    })
    .filter(Boolean);

  const webpName = entry => entry.name.replace(/(?:\.preview)?\.[^.]+$/iu, "") + ".webp";
  const serve = async (request, response, id, { download = false, preview = false, save = false, text = false } = {}) => {
    const entry = resolveEntry(id);
    if (!entry) {
      response.writeHead(404);
      response.end("Media not found");
      return;
    }
    let servedPath = entry.path;
    let servedType = entry.mimeType;
    if (preview && !download) {
      try {
        servedPath = await createPreview(entry, preview === "display");
        servedType = "image/webp";
      } catch {
        response.writeHead(422);
        response.end("Image conversion failed");
        return;
      }
    }

    let stat;
    try {
      stat = await fsp.stat(servedPath);
      if (!stat.isFile()) throw new Error("not a file");
    } catch {
      entries.delete(id);
      response.writeHead(404);
      response.end("Media file is unavailable");
      return;
    }

    const plainText = text && /\.(?:md|txt|csv|json|jsonl|yaml|yml|toml|xml|html?|css|scss|[cm]?[jt]sx?|py|sh|ps1|bat|rs|go|java|c|h|cpp|sql|log)$/iu.test(entry.path);
    if (plainText) servedType = "text/plain; charset=utf-8";
    const name = preview && !download ? webpName(entry) : entry.name;
    const disposition = download || save || (!plainText && !inlineTypes.test(servedType) && servedType !== "application/pdf") ? "attachment" : "inline";
    const headers = {
      "Accept-Ranges": "bytes",
      "Cache-Control": text ? "private, no-store" : "private, max-age=3600",
      "Content-Type": servedType,
      "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(name)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'",
    };
    const range = request.headers.range;
    if (!range) {
      response.writeHead(200, { ...headers, "Content-Length": stat.size });
      fs.createReadStream(servedPath).pipe(response);
      return;
    }

    const match = /^bytes=(\d*)-(\d*)$/u.exec(range);
    if (!match) {
      response.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      response.end();
      return;
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= stat.size) {
      response.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      response.end();
      return;
    }
    response.writeHead(206, {
      ...headers,
      "Content-Length": end - start + 1,
      "Content-Range": `bytes ${start}-${end}/${stat.size}`,
    });
    fs.createReadStream(servedPath, { start, end }).pipe(response);
  };

  function findUpload({ name, digest }) {
    const file = path.join(uploadRoot, digest + "__" + safeUploadName(name));
    const id = createHash("sha256").update(path.resolve(file).toLowerCase()).digest("hex").slice(0, 32);
    return resolveMany([id])[0];
  }
  const displayImage = async entry => ({
    bytes: await fsp.readFile(await createPreview(entry, true)), name: webpName(entry), mimeType: "image/webp",
  });
  return { htmlDelivery, register, reference, restoreUploads, upload, store, resolveMany, findUpload, serve, displayImage, previewLinks, cos };
};
