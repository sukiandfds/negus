import { defaultBaseUrl, defaultLegacyModel, imageInstallationRoot } from "./image-settings.mjs";
import { mimeFromPath, readImageResponse } from "./image-client-common.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { imageSize } from "image-size";
import { imageResolutionForModel, normalizeProviderImageSize } from "./image-contract.mjs";
import { saveImageResponse } from "./image-output.mjs";

const localSecretsFile = path.join(imageInstallationRoot, "runtime/secrets.env");
try {
  process.loadEnvFile(localSecretsFile);
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

const addOptionalFields = (target, request) => {
  if (request.complexity) target.complexity = request.complexity;
  if (request.resolution && !/-[24]k$/i.test(target.model)) {
    if (/^\d+:\d+$/.test(target.size)) target.size = request.resolution + ":" + target.size;
  }
  if (request.quality) target.quality = request.quality;
  if (request.targetSize) target.target_size = request.targetSize;
  return target;
};

const greatestCommonDivisor = (left, right) => {
  let a = left;
  let b = right;
  while (b) [a, b] = [b, a % b];
  return a;
};

const sizeFromReferenceImage = async (imagePath, model, resolution) => {
  let dimensions;
  try {
    dimensions = imageSize(await fs.readFile(imagePath));
  } catch (error) {
    throw new Error(`Could not read the aspect ratio from ${imagePath}: ${error.message}`);
  }
  if (!dimensions.width || !dimensions.height) {
    throw new Error(`Could not read the aspect ratio from ${imagePath}`);
  }
  const divisor = greatestCommonDivisor(dimensions.width, dimensions.height);
  return normalizeProviderImageSize(
    `${dimensions.width / divisor}:${dimensions.height / divisor}`,
    resolution || imageResolutionForModel(model),
  );
};

export const createHappyEveringImageClient = ({
  apiKey = process.env.NEGUS_IMAGE_API_KEY || process.env.LYNN_IMAGE_API_KEY || "",
  baseUrl = process.env.NEGUS_IMAGE_BASE_URL || process.env.LYNN_IMAGE_BASE_URL || defaultBaseUrl,
  model = process.env.NEGUS_IMAGE_MODEL || process.env.LYNN_IMAGE_MODEL || defaultLegacyModel,
  defaultSize = process.env.NEGUS_IMAGE_DEFAULT_SIZE || process.env.LYNN_IMAGE_DEFAULT_SIZE || "1024x1024",
  outputDirectory = process.env.NEGUS_IMAGE_OUTPUT_DIR || process.env.LYNN_IMAGE_OUTPUT_DIR || "",
  timeoutMs = Number(process.env.NEGUS_IMAGE_TIMEOUT_MS || process.env.LYNN_IMAGE_TIMEOUT_MS || 180_000),
  fetchImpl = fetch,
} = {}) => {
  const normalizedBaseUrl = baseUrl.replace(/\/+$/u, "");

  const request = async (endpoint, init, signal) => {
    if (!apiKey.trim()) throw new Error("NEGUS_IMAGE_API_KEY is not configured. Set it and restart Codex.");
    let response;
    try {
      response = await fetchImpl(`${normalizedBaseUrl}${endpoint}`, {
        ...init,
        headers: { Authorization: `Bearer ${apiKey}`, ...(init.headers || {}) },
        signal,
      });
    } catch (error) {
      throw new Error(`HappyEvering image request could not be completed: ${error.message}`, {cause:error});
    }
    const body = await readImageResponse(response, "HappyEvering");
    return { response, body };
  };

  const run = async ({ endpoint, requestBody, formData, prefix, outputName, requestOutputDirectory }) => {
    const selectedModel = requestBody.model || model;
    const startedAt = Date.now();
    process.stderr.write(`[negus-image] timing request_started model=${selectedModel}\n`);
    const signal = AbortSignal.timeout(timeoutMs);
    let submission;
    try {
      submission = await request(endpoint, formData ? { method: "POST", body: formData } : {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      }, signal);
    } catch (error) {
      process.stderr.write(`[negus-image] timing request_failed duration_ms=${Date.now() - startedAt}\n`);
      throw error;
    }
    const providerReturnedAt = Date.now();
    process.stderr.write(`[negus-image] timing provider_returned duration_ms=${providerReturnedAt - startedAt}\n`);
    const completed = submission.body;
    const outputs = await saveImageResponse({
      response: completed,
      outputDirectory: requestOutputDirectory || outputDirectory,
      outputName,
      prefix,
      fetchImpl,
      apiKey,
      baseUrl: normalizedBaseUrl,
      timeoutMs,
      signal,
    });
    process.stderr.write(`[negus-image] timing image_saved duration_ms=${Date.now() - providerReturnedAt} total_ms=${Date.now() - startedAt}\n`);
    return {
      model: selectedModel,
      outputs,
      usage: completed?.usage || null,
      revisedPrompt: completed?.data?.[0]?.revised_prompt || null,
    };
  };

  const generate = async (requestArgs) => {
    const prompt = String(requestArgs.prompt || "").trim();
    if (!prompt) throw new Error("prompt is required");
    const selectedModel = requestArgs.model || model;
    const requestBody = addOptionalFields({
      model: selectedModel,
      prompt,
      n: requestArgs.n || 1,
      size: requestArgs.size || defaultSize,
      response_format: "b64_json",
    }, requestArgs);
    return run({
      endpoint: "/images/generations",
      requestBody,
      prefix: "generated",
      outputName: requestArgs.outputName,
      requestOutputDirectory: requestArgs.outputDirectory,
    });
  };

  const edit = async (requestArgs) => {
    const prompt = String(requestArgs.prompt || "").trim();
    if (!prompt) throw new Error("prompt is required");
    const imagePaths = (requestArgs.imagePaths || []).map((item) => path.resolve(item));
    if (!imagePaths.length) throw new Error("At least one reference image is required");
    const selectedModel = requestArgs.model || model;
    let selectedSize = requestArgs.size;
    if (!selectedSize && requestArgs.aspectSourceImageIndex !== undefined) {
      const index = Number(requestArgs.aspectSourceImageIndex);
      if (!Number.isInteger(index) || index < 1 || index > imagePaths.length) {
        throw new Error(`aspect_source_image_index must reference one of the ${imagePaths.length} input images`);
      }
      selectedSize = await sizeFromReferenceImage(imagePaths[index - 1], selectedModel, requestArgs.resolution);
    }
    const formData = new FormData();
    const requestBody = addOptionalFields({
      model: selectedModel,
      prompt,
      n: requestArgs.n || 1,
      size: selectedSize || defaultSize,
      response_format: "b64_json",
    }, requestArgs);
    for (const [key, value] of Object.entries(requestBody)) formData.append(key, String(value));
    for (const imagePath of imagePaths) {
      const buffer = await fs.readFile(imagePath);
      formData.append("image", new Blob([buffer], { type: mimeFromPath(imagePath) }), path.basename(imagePath));
    }
    if (requestArgs.maskPath) {
      const maskPath = path.resolve(requestArgs.maskPath);
      if (path.extname(maskPath).toLowerCase() !== ".png") throw new Error("mask_path must point to a PNG file");
      formData.append("mask", new Blob([await fs.readFile(maskPath)], { type: "image/png" }), path.basename(maskPath));
    }
    return run({
      endpoint: "/images/edits",
      requestBody,
      formData,
      prefix: "edited",
      outputName: requestArgs.outputName,
      requestOutputDirectory: requestArgs.outputDirectory,
    });
  };

  const listModels = async () => {
    const {body} = await request("/models", {method:"GET"}, AbortSignal.timeout(10000));
    if (!Array.isArray(body.data)) throw new Error("Provider returned an invalid model catalog");
    return body.data.map(entry => entry.id)
      .filter(id => /^gpt-image-\d+(?:\.\d+)*(?:-(?:flare|sunburst))?$/.test(id))
      .sort((a,b) => {
        const version = id => id.slice(10).split("-")[0];
        const rank = id => id.endsWith("-flare") ? 0 : id.endsWith("-sunburst") ? 1 : 2;
        return version(b).localeCompare(version(a), "en", {numeric:true}) || rank(a)-rank(b);
      });
  };

  const listPrices = async (models) => {
    if (normalizedBaseUrl !== defaultBaseUrl || process.platform !== "win32") return {pricing_status:"Panel pricing unavailable for this endpoint"};
    const command = `
      $ErrorActionPreference='Stop'
      $s=Import-Clixml (Join-Path $env:LOCALAPPDATA 'NegusImage/panel-token.xml')
      $headers=@{Authorization="Bearer "+[Net.NetworkCredential]::new('',$s).Password}
      $r=Invoke-RestMethod https://api.happyevering.xyz/api/pricing -Headers $headers -TimeoutSec 8
      if (!$r.success) {throw 'Pricing unavailable'}
      ConvertTo-Json -Compress -Depth 6 -InputObject @($r.data | Where-Object model_name -like 'gpt-image-*' | Select-Object model_name,model_price,billing_mode,billing_expr,enable_groups)
    `;
    try {
      const {stdout} = await promisify(execFile)("powershell.exe", ["-NoProfile","-NonInteractive","-Command",command], {windowsHide:true,timeout:12000});
      return {prices:JSON.parse(stdout).filter(row => models.includes(row.model_name)), pricing_note:"Provider pricing fields. For tiered_expr use billing_expr; model_price zero does not mean free."};
    } catch { return {pricing_status:"Panel pricing unavailable"}; }
  };
  return { generate, edit, listModels, listPrices };
};
