import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { imageSize } from "image-size";
import { createFastImageClient } from "./fast-image-client.mjs";
import { createHappyEveringImageClient } from "./happyevering-client.mjs";
import {
  createImageSettingsStore,
  defaultBaseUrl,
  defaultFastModel,
  defaultLegacyModel,
  defaultOutputDirectory,
  imageInstallationRoot,
  requireImageConnection,
} from "./image-settings.mjs";
import {
  isSunburstOrFlare,
  modelForImageResolution,
  providerImageRequestFromArgs,
} from "./image-contract.mjs";
import { createImageRunStore, publicImageRun } from "./image-run-store.mjs";

export const imageServiceErrorInfo = (error, defaults = {}) => {
  const source = error?.publicError || error || {};
  const message = String(source.message || "图片请求失败").trim().slice(0, 4000);
  const providerStatus = Number(source.providerStatus || source.statusCode || 0) || undefined;
  let code = source.code || defaults.code || "image_failed";
  let stage = source.stage || defaults.stage || "provider";
  let submissionState = source.submissionState || defaults.submissionState || "unknown";
  let nextAction = source.nextAction || defaults.nextAction || "";
  let retryable = Object.hasOwn(source, "retryable") ? Boolean(source.retryable) : Boolean(defaults.retryable);
  if (!source.code) {
    if (source.imageModelUnavailable) {
      code = "model_unavailable";
      submissionState = "rejected";
      nextAction = "重新选择可用模型后再提交；系统没有自动更换模型重试。";
      retryable = false;
    } else if (providerStatus === 429 && /余额|额度|quota/i.test(message)) {
      code = "quota_exhausted";
      submissionState = "rejected";
      nextAction = "检查供应商余额后再由用户重新提交。";
      retryable = false;
    } else if (providerStatus === 429) {
      code = "rate_limited";
      submissionState = "rejected";
      nextAction = "等待供应商限流恢复后再由用户重新提交。";
      retryable = false;
    } else if (providerStatus === 401 || providerStatus === 403) {
      code = "provider_auth_failed";
      submissionState = "rejected";
      nextAction = "检查图片配置的分组 Key 和接口地址。";
      retryable = false;
    } else if (providerStatus) {
      code = "provider_rejected";
      submissionState = "rejected";
      nextAction = "按供应商返回的错误修正请求后再提交。";
      retryable = false;
    } else if (/中断|timeout|timed out|abort/i.test(message)) {
      code = "result_unknown";
      submissionState = "unknown";
      nextAction = "先核对供应商记录；需要重试时创建新的请求。";
      retryable = false;
    }
  }
  return {
    code,
    stage,
    submissionState,
    message,
    nextAction,
    retryable,
    ...(providerStatus ? { providerStatus } : {}),
    ...(source.providerCode ? { providerCode: source.providerCode } : {}),
    ...(Array.isArray(source.availableModels) ? { availableModels: source.availableModels } : {}),
  };
};

export class ImageServiceError extends Error {
  constructor(info) {
    super(info.message);
    this.name = "ImageServiceError";
    this.publicError = info;
    Object.assign(this, info, {
      statusCode: info.code === "invalid_request" || info.code === "configuration_missing" ? 400 : 502,
      publicWorkError: true,
    });
  }
}

const configuredAdapter = createClient => {
  if (createClient) return createClient;
  const mode = String(process.env.NEGUS_IMAGE_PROVIDER_MODE || "flare").trim().toLowerCase();
  return mode === "legacy" ? createHappyEveringImageClient : createFastImageClient;
};

const normalizeOutputs = outputs => (Array.isArray(outputs) ? outputs : []).map(output => ({
  ...(output.path ? { path: output.path } : {}),
  ...(output.url ? { url: output.url } : {}),
  ...(output.mimeType ? { mimeType: output.mimeType } : {}),
  ...(Number.isFinite(output.width) && output.width > 0 ? { width: output.width } : {}),
  ...(Number.isFinite(output.height) && output.height > 0 ? { height: output.height } : {}),
  ...(output.bytes ? { bytes: output.bytes } : {}),
  saveState: output.saveState || (output.path ? "saved" : "failed"),
  ...(output.saveError ? { saveError: String(output.saveError).slice(0, 1000) } : {}),
}));

const resultFromRecord = record => ({
  runId: record.runId,
  idempotencyKey: record.idempotencyKey,
  state: record.status,
  operation: record.operation,
  model: record.model,
  requestedModel: record.requestedModel,
  configurationId: record.configurationId,
  configurationRevision: record.configurationRevision,
  quality: record.quality,
  qualitySource: record.qualitySource,
  ratio: record.ratio,
  size: record.size,
  resolution: record.resolution,
  outputs: record.outputs,
  usage: record.usage,
  timings: record.timings,
  warnings: record.warnings || [],
});

export function createImageService({
  store = createImageSettingsStore(),
  stateFile = "",
  outputDirectory = "",
  awaitOutput = true,
  createClient,
  createCatalog = createHappyEveringImageClient,
  runs = createImageRunStore({ stateFile }),
} = {}) {
  const inflight = new Map();
  const mode = () => String(process.env.NEGUS_IMAGE_PROVIDER_MODE || "flare").trim().toLowerCase();
  const defaultModelFor = () => mode() === "legacy" ? defaultLegacyModel : defaultFastModel;
  const readConfiguration = async context => {
    const settings = context.settings || await store.read();
    const entry = context.configuration || settings.configurations?.find(item => item.id === settings.defaultId);
    if (!entry) throw new ImageServiceError(imageServiceErrorInfo({
      code: "configuration_missing",
      stage: "prepare",
      submissionState: "not_submitted",
      message: "请在设置 → 图片生成中选择默认配置并保存模型。",
      nextAction: "打开图片生成设置，选择默认配置并保存后重试。",
      retryable: false,
    }));
    return { settings, entry };
  };
  const clientOptions = (entry, plan, context) => ({
    ...requireImageConnection(entry),
    model: plan.model,
    awaitOutput: context.awaitOutput ?? awaitOutput,
    outputDirectory: path.resolve(imageInstallationRoot, context.outputDirectory || outputDirectory || process.env.NEGUS_IMAGE_OUTPUT_DIR || defaultOutputDirectory),
  });
  const resolvePlan = async (operation, args, context = {}) => {
    const { settings, entry } = await readConfiguration(context);
    const connection = requireImageConnection(entry);
    const baseUrl = connection.baseUrl || process.env.NEGUS_IMAGE_BASE_URL || process.env.LYNN_IMAGE_BASE_URL || defaultBaseUrl;
    const catalogOptions = { ...connection, baseUrl, outputDirectory: path.resolve(imageInstallationRoot, context.outputDirectory || outputDirectory || defaultOutputDirectory) };
    const catalog = createCatalog(catalogOptions);
    let requestedModel = args.model || "";
    let modelSource = requestedModel ? "request" : "configuration";
    if (!requestedModel && args.model_policy === "latest") {
      const models = await catalog.listModels();
      requestedModel = models[0] || "";
      modelSource = "latest";
      if (!requestedModel) throw new Error("当前供应商没有可用的图片模型");
    }
    if (!requestedModel) requestedModel = entry.model || defaultModelFor();
    if (!args.model && args.model_policy !== "latest" && args.resolution && /^gpt-image-2(?:-[24]k)?$/u.test(requestedModel)) {
      requestedModel = modelForImageResolution(args.resolution);
      modelSource = "resolution";
    }
    let size = args.size;
    const supportsMax = isSunburstOrFlare(requestedModel);
    if (!size && supportsMax && args.image_paths?.length) {
      const index = (args.aspect_source_image_index || 1) - 1;
      if (!Number.isInteger(index) || !args.image_paths[index]) {
        throw new ImageServiceError(imageServiceErrorInfo({
          code: "invalid_request",
          stage: "prepare",
          submissionState: "not_submitted",
          message: "参考图片序号无效。",
          nextAction: "检查参考图顺序和 aspect_source_image_index。",
          retryable: false,
        }));
      }
      const dimensions = imageSize(await fs.readFile(args.image_paths[index]));
      size = `${dimensions.width}:${dimensions.height}`;
    }
    const configuredQuality = String(entry.quality || "").trim();
    const requestedQuality = args.quality || configuredQuality || "";
    const automaticQuality = supportsMax && baseUrl === defaultBaseUrl ? "max" : "";
    const quality = requestedQuality || automaticQuality || "auto";
    const providerQuality = requestedQuality || automaticQuality || undefined;
    const qualitySource = args.quality ? "request" : configuredQuality ? "configuration" : "automatic";
    const request = {
      ...providerImageRequestFromArgs({ ...args, size, model: requestedModel, quality: providerQuality }),
      complexity: args.complexity,
      resolution: args.resolution,
      imagePaths: args.image_paths,
      maskPath: args.mask_path,
      outputDirectory: context.outputDirectory || outputDirectory || process.env.NEGUS_IMAGE_OUTPUT_DIR || defaultOutputDirectory,
    };
    const normalizedSize = String(request.size || "");
    const ratio = /^[1-4]K:(.+)$/iu.exec(normalizedSize)?.[1]
      || (/^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/u.test(normalizedSize) ? normalizedSize : "")
      || (/^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/u.test(String(args.size || "")) ? String(args.size) : "");
    return {
      operation,
      settingsRevision: settings.revision || "",
      configurationId: entry.id,
      entry,
      connection,
      catalog,
      catalogOptions,
      model: request.model || requestedModel,
      requestedModel,
      modelSource,
      quality,
      qualitySource,
      ratio,
      size: request.size || "",
      resolution: String(args.resolution || ""),
      request,
    };
  };
  const providerFailure = async (error, plan) => {
    const info = imageServiceErrorInfo(error);
    if (error?.imageModelUnavailable) {
      try {
        const availableModels = await plan.catalog.listModels();
        if (availableModels.length) info.availableModels = availableModels;
      } catch {}
    }
    return new ImageServiceError(info);
  };
  const existingResult = record => {
    if (record.status === "succeeded" || record.status === "partial") return resultFromRecord(record);
    const info = record.error || imageServiceErrorInfo({
      code: record.status === "unknown" ? "result_unknown" : "image_failed",
      stage: "provider",
      submissionState: record.status === "unknown" ? "unknown" : "rejected",
      message: "这次生图没有成功，系统没有自动重试。",
      nextAction: "核对供应商记录后再决定是否创建新请求。",
      retryable: false,
    });
    throw new ImageServiceError({ ...info, runId: record.runId });
  };
  const perform = async (operation, args, context = {}) => {
    const idempotencyKey = String(args.idempotency_key || args.idempotencyKey || context.idempotencyKey || randomUUID());
    const scope = String(context.scope || "default");
    const existing = await runs.findByIdempotencyKey(`${scope}:${operation}`, idempotencyKey);
    if (existing) return existingResult(existing);
    const plan = await resolvePlan(operation, args, context);
    const created = await runs.create({
      idempotencyKey,
      scope: `${scope}:${operation}`,
      operation,
      status: "submitting",
      configurationId: plan.configurationId,
      configurationRevision: plan.settingsRevision,
      model: plan.model,
      requestedModel: plan.requestedModel,
      quality: plan.quality,
      qualitySource: plan.qualitySource,
      ratio: plan.ratio,
      size: plan.size,
      resolution: plan.resolution,
      n: plan.request.n || 1,
      inputCount: args.image_paths?.length || 0,
      metadata: {
        ...(context.metadata || {}),
        modelSource: plan.modelSource,
      },
    });
    if (!created.created) return existingResult(created.record);
    const runId = created.record.runId;
    try {
      await runs.update(runId, { status: "generating" });
      const factory = configuredAdapter(createClient);
      const result = await factory(clientOptions(plan.entry, plan, context))[operation]({
        ...plan.request,
        outputDirectory: clientOptions(plan.entry, plan, context).outputDirectory,
      });
      const outputs = normalizeOutputs(result?.outputs);
      if (!outputs.length) {
        const missing = imageServiceErrorInfo({
          code: "empty_provider_result",
          stage: "provider",
          submissionState: "unknown",
          message: "供应商没有返回可用图片；系统没有自动重试。",
          nextAction: "先核对供应商记录，再决定是否创建新请求。",
          retryable: false,
        });
        await runs.update(runId, { status: "unknown", error: missing });
        throw new ImageServiceError({ ...missing, runId });
      }
      const warnings = outputs.filter(output => output.saveState === "failed").map(output => output.saveError || "本地图片保存失败，已保留供应商结果。");
      const status = warnings.length ? "partial" : "succeeded";
      const stored = await runs.update(runId, {
        status,
        model: String(result?.model || plan.model),
        outputs,
        usage: result?.usage || null,
        timings: result?.timings || {},
        warnings,
        error: null,
      });
      return resultFromRecord(stored);
    } catch (error) {
      if (error instanceof ImageServiceError) throw error;
      const wrapped = await providerFailure(error, plan);
      await runs.update(runId, {
        status: wrapped.submissionState === "unknown" ? "unknown" : "failed",
        error: wrapped.publicError,
      });
      throw new ImageServiceError({ ...wrapped.publicError, runId });
    }
  };
  const invoke = (operation, args = {}, context = {}) => {
    const idempotencyKey = String(args.idempotency_key || args.idempotencyKey || context.idempotencyKey || "");
    const scope = String(context.scope || "default");
    const key = `${scope}:${operation}:${idempotencyKey}`;
    if (!idempotencyKey) return perform(operation, args, context);
    if (inflight.has(key)) return inflight.get(key);
    const operationPromise = perform(operation, args, context);
    inflight.set(key, operationPromise);
    operationPromise.finally(() => inflight.delete(key)).catch(() => {});
    return operationPromise;
  };
  const generate = async (args, context) => {
    if (!String(args?.prompt || "").trim()) {
      throw new ImageServiceError(imageServiceErrorInfo({
        code: "invalid_request",
        stage: "prepare",
        submissionState: "not_submitted",
        message: "提示词为空。",
        nextAction: "填写图片要求后重试。",
        retryable: false,
      }));
    }
    return invoke("generate", args, context);
  };
  const edit = async (args, context) => {
    if (!String(args?.prompt || "").trim()) {
      throw new ImageServiceError(imageServiceErrorInfo({
        code: "invalid_request",
        stage: "prepare",
        submissionState: "not_submitted",
        message: "提示词为空。",
        nextAction: "填写图片要求后重试。",
        retryable: false,
      }));
    }
    if (!Array.isArray(args?.image_paths) || !args.image_paths.length) {
      throw new ImageServiceError(imageServiceErrorInfo({
        code: "invalid_request",
        stage: "prepare",
        submissionState: "not_submitted",
        message: "至少需要一张参考图片。",
        nextAction: "按提示词引用顺序提供参考图片。",
        retryable: false,
      }));
    }
    return invoke("edit", args, context);
  };
  return {
    generate,
    edit,
    resolveRequest: (operation, args, context) => resolvePlan(operation, args, context),
    snapshot: async () => {
      const settings = await store.read();
      const entry = settings.configurations?.find(item => item.id === settings.defaultId);
      return { settings, ...(entry ? { entry } : {}) };
    },
    listModels: async context => {
      const plan = await resolvePlan("generate", {}, context);
      return plan.catalog.listModels();
    },
    defaultModel: async context => {
      const { entry } = await readConfiguration(context || {});
      return entry.model || defaultModelFor();
    },
    listPrices: async (models, context) => {
      const plan = await resolvePlan("generate", {}, context);
      return plan.catalog.listPrices(models);
    },
    testConfiguration: (entry, args = {}, context = {}) => generate(args, {
      ...context,
      configuration: entry,
      settings: { configurations: [entry], defaultId: entry.id, revision: context.configurationRevision || "" },
      scope: context.scope || "image-config-test",
    }),
    getRun: async runId => {
      const record = await runs.get(runId);
      return record ? publicImageRun(record) : null;
    },
    listRuns: async filter => (await runs.list(filter)).map(publicImageRun),
    close: () => runs.close(),
  };
}

export const createConfiguredImageClient = options => createImageService(options);
