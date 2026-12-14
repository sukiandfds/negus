import { defaultBaseUrl, defaultFastModel } from "./image-settings.mjs";
import { outputFromBody, readImageResponse } from "./image-client-common.mjs";
import { markImageModelError } from "./image-model-error.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { normalizeImageModelSize } from "./image-contract.mjs";

const normalizeRequestSize = (value, model) => {
  const text = String(value || "").trim();
  const resolutionRatio = /^(1K|2K|4K):(.+)$/iu.exec(text);
  if (!resolutionRatio || !/^gpt-image-2\.5-(?:sunburst|flare)$/u.test(model || "")) return value;
  return normalizeImageModelSize(resolutionRatio[2], resolutionRatio[1].toUpperCase(), model);
};

export const createFastImageClient = ({
  apiKey = process.env.NEGUS_IMAGE_API_KEY || process.env.LYNN_IMAGE_API_KEY || "",
  baseUrl = process.env.NEGUS_IMAGE_BASE_URL || process.env.LYNN_IMAGE_BASE_URL || defaultBaseUrl,
  model = process.env.NEGUS_FAST_IMAGE_MODEL || defaultFastModel,
  timeoutMs = Number(process.env.NEGUS_FAST_IMAGE_TIMEOUT_MS || 300_000),
  awaitOutput = false,
  outputDirectory = process.env.NEGUS_IMAGE_OUTPUT_DIR || "",
  fetchImpl = fetch,
} = {}) => {
  const root = baseUrl.replace(/\/+$/u, "");
  const call = async (endpoint, init) => {
    if (!apiKey.trim()) throw new Error("NEGUS_IMAGE_API_KEY is not configured");
    const response = await fetchImpl(`${root}${endpoint}`, {
      ...init,
      headers: { Authorization: `Bearer ${apiKey}`, ...(init.headers || {}) },
      signal: AbortSignal.timeout(timeoutMs),
    });
    return readImageResponse(response, "Fast");
  };

  const finish = async (body, startedAt, responseAt, prefix = "generated") => {
    const outputs = body?.url ? [body] : outputFromBody(body);
    if (!outputs.length) throw markImageModelError(new Error(body?.error?.message || body?.message || "Provider returned no image URL"), body?.error?.code, body?.error?.message || body?.message);
    const outputsWithPaths = outputs.map(({ url, mimeType, width, height }, index) => ({
      url,
      mimeType,
      ...(outputDirectory ? { path: path.join(outputDirectory, `${prefix}-${Date.now()}${outputs.length > 1 ? `-${index + 1}` : ""}.png`) } : {}),
      ...(mimeType ? { mimeType } : {}),
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
    }));
    for (const output of outputsWithPaths) {
      if (!output.path) continue;
      const save = materializeWithRetry(output.url, output.path);
      if (awaitOutput) await save;
      else {
        const background = save.catch((error) => {
          process.stderr.write(`[negus-image] background_save_failed path=${output.path} error=${error.message}\n`);
        });
        if (output.url.startsWith("data:")) await background;
      }
    }
    return {
      model: body.model || model,
      outputs: outputsWithPaths,
      usage: body.usage || null,
      timings: { provider_response_ms: responseAt - startedAt },
    };
  };

  const generate = async ({ prompt, size, n = 1, quality, complexity, resolution, targetSize, stream = false, model: selectedModel } = {}) => {
    const startedAt = Date.now();
    const requestModel = selectedModel || model;
    const body = await call("/images/generations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: requestModel, prompt, size: normalizeRequestSize(resolution && /^\d+:\d+$/.test(size) ? resolution + ":" + size : size, requestModel), target_size: targetSize, n, quality, complexity, response_format: "url", ...(stream ? { stream: true } : {}) }),
    });
    return finish(body, startedAt, Date.now(), "generated");
  };

  const edit = async ({ prompt, imagePaths, size, n = 1, quality, complexity, resolution, targetSize, maskPath, stream = false, model: selectedModel } = {}) => {
    const startedAt = Date.now();
    const requestModel = selectedModel || model;
    const form = new FormData();
    for (const [key, value] of Object.entries({ model: requestModel, prompt, size: normalizeRequestSize(resolution && /^\d+:\d+$/.test(size) ? resolution + ":" + size : size, requestModel), target_size: targetSize, n, quality, complexity, response_format: "url", ...(stream ? { stream: true } : {}) })) {
      if (value !== undefined && value !== "") form.append(key, String(value));
    }
    for (const imagePath of imagePaths || []) form.append("image", new Blob([await fs.readFile(imagePath)]), path.basename(imagePath));
    if (maskPath) form.append("mask", new Blob([await fs.readFile(maskPath)], { type: "image/png" }), path.basename(maskPath));
    const body = await call("/images/edits", { method: "POST", body: form });
    return finish(body, startedAt, Date.now(), "edited");
  };

  const materialize = async (url, outputPath) => {
    const startedAt = Date.now();
    let bytes;
    if (url.startsWith("data:")) {
      const comma = url.indexOf(",");
      if (comma < 0) throw new Error("Fast image data URL is invalid");
      bytes = Buffer.from(url.slice(comma + 1), url.slice(0, comma).endsWith(";base64") ? "base64" : "utf8");
    } else {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) throw new Error(`Fast image download failed: HTTP ${response.status}`);
      bytes = Buffer.from(await response.arrayBuffer());
    }
    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.writeFile(outputPath, bytes, { flag: "wx" });
    return { path: outputPath, bytes: bytes.length, materialize_ms: Date.now() - startedAt };
  };

  const materializeWithRetry = async (url, outputPath) => {
    const attempts = Math.max(1, Number(process.env.NEGUS_IMAGE_SAVE_RETRIES || 3));
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try { return await materialize(url, outputPath); } catch (error) {
        lastError = error;
        if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, 150 * 2 ** (attempt - 1)));
      }
    }
    throw lastError;
  };

  return { generate, edit, materialize };
};
