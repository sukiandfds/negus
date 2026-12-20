import { randomUUID } from "node:crypto";
import { readStateFile, writeJsonFileAtomic } from "../persistence/json-file.mjs";

const version = 1;
const active = new Set(["queued", "submitting", "generating", "provider_ready", "saving"]);
const safeText = (value, limit = 4000) => String(value ?? "").trim().slice(0, limit);
const clone = value => structuredClone(value);

const publicOutput = output => ({
  ...(output.path ? { path: safeText(output.path, 2000) } : {}),
  ...(output.url ? { url: safeText(output.url, 8000) } : {}),
  ...(output.mimeType ? { mimeType: safeText(output.mimeType, 120) } : {}),
  ...(Number.isFinite(output.width) && output.width > 0 ? { width: Math.round(output.width) } : {}),
  ...(Number.isFinite(output.height) && output.height > 0 ? { height: Math.round(output.height) } : {}),
  saveState: ["saved", "failed", "pending"].includes(output.saveState) ? output.saveState : output.path ? "saved" : "failed",
  ...(output.saveError ? { saveError: safeText(output.saveError, 1000) } : {}),
});

const publicError = error => error ? {
  code: safeText(error.code || "image_failed", 80),
  stage: safeText(error.stage || "provider", 80),
  submissionState: safeText(error.submissionState || "unknown", 40),
  message: safeText(error.message, 4000),
  nextAction: safeText(error.nextAction, 1000),
  retryable: Boolean(error.retryable),
  ...(error.providerStatus ? { providerStatus: Number(error.providerStatus) } : {}),
  ...(error.providerCode ? { providerCode: safeText(error.providerCode, 120) } : {}),
  ...(Array.isArray(error.availableModels) ? { availableModels: error.availableModels.slice(0, 50).map(item => safeText(item, 240)) } : {}),
} : null;

export const publicImageRun = record => clone({
  runId: record.runId,
  idempotencyKey: record.idempotencyKey,
  scope: record.scope,
  operation: record.operation,
  status: record.status,
  configurationId: record.configurationId,
  configurationRevision: record.configurationRevision,
  model: record.model,
  requestedModel: record.requestedModel,
  quality: record.quality,
  qualitySource: record.qualitySource,
  ratio: record.ratio,
  size: record.size,
  resolution: record.resolution,
  n: record.n,
  inputCount: record.inputCount,
  metadata: record.metadata,
  outputs: record.outputs,
  usage: record.usage,
  timings: record.timings,
  warnings: record.warnings,
  error: record.error,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
});

export function createImageRunStore({ stateFile = "" } = {}) {
  let loaded = false;
  let records = [];
  let pending = Promise.resolve();
  const serialize = operation => {
    const work = pending.then(operation, operation);
    pending = work.catch(() => {});
    return work;
  };
  const persist = () => stateFile
    ? writeJsonFileAtomic(stateFile, { version, runs: records }, { mode: 0o600 })
    : Promise.resolve();
  const load = async () => {
    if (loaded) return;
    const stored = stateFile
      ? await readStateFile(stateFile, { version, runs: [] }, state =>
          state.version === version && Array.isArray(state.runs)
          && state.runs.every(run => typeof run?.runId === "string" && typeof run?.status === "string"))
      : { version, runs: [] };
    records = stored.runs.map(run => active.has(run.status)
      ? {
          ...run,
          status: "unknown",
          updatedAt: new Date().toISOString(),
          error: {
            code: "result_unknown",
            stage: "provider",
            submissionState: "unknown",
            message: "项目服务重启后，上次生图结果需要核对供应商记录；系统没有自动重试。",
            nextAction: "先核对供应商记录；确认未提交或需要重试时创建新的请求。",
            retryable: false,
          },
        }
      : run);
    if (stored.runs.some(run => active.has(run.status))) await persist();
    loaded = true;
  };
  return {
    create: value => serialize(async () => {
      await load();
      if (value.idempotencyKey) {
        const existing = records.find(run => run.scope === value.scope && run.idempotencyKey === value.idempotencyKey);
        if (existing) return { created: false, record: clone(existing) };
      }
      const now = new Date().toISOString();
      const record = {
        runId: value.runId || randomUUID(),
        idempotencyKey: safeText(value.idempotencyKey, 1000),
        scope: safeText(value.scope || "default", 500),
        operation: value.operation,
        status: safeText(value.status || "submitting", 40),
        configurationId: safeText(value.configurationId, 200),
        configurationRevision: safeText(value.configurationRevision, 200),
        model: safeText(value.model, 240),
        requestedModel: safeText(value.requestedModel, 240),
        quality: safeText(value.quality, 40),
        qualitySource: safeText(value.qualitySource, 40),
        ratio: safeText(value.ratio, 100),
        size: safeText(value.size, 100),
        resolution: safeText(value.resolution, 20),
        n: Number.isSafeInteger(value.n) ? value.n : 1,
        inputCount: Number.isSafeInteger(value.inputCount) ? value.inputCount : 0,
        metadata: value.metadata && typeof value.metadata === "object" ? clone(value.metadata) : {},
        outputs: [],
        usage: null,
        timings: {},
        warnings: [],
        error: null,
        createdAt: value.createdAt || now,
        updatedAt: now,
      };
      records = [...records, record].slice(-500);
      await persist();
      return { created: true, record: clone(record) };
    }),
    update: (runId, values) => serialize(async () => {
      await load();
      const index = records.findIndex(run => run.runId === runId);
      if (index < 0) throw new Error(`找不到生图运行记录：${runId}`);
      const next = {
        ...records[index],
        ...values,
        ...(values.outputs ? { outputs: values.outputs.map(publicOutput) } : {}),
        ...(Object.hasOwn(values, "error") ? { error: publicError(values.error) } : {}),
        metadata: values.metadata && typeof values.metadata === "object" ? clone(values.metadata) : records[index].metadata,
        updatedAt: new Date().toISOString(),
      };
      records[index] = next;
      await persist();
      return clone(next);
    }),
    get: runId => serialize(async () => {
      await load();
      const record = records.find(item => item.runId === runId);
      return record ? clone(record) : null;
    }),
    findByIdempotencyKey: (scope, idempotencyKey) => serialize(async () => {
      await load();
      if (!idempotencyKey) return null;
      const record = records.find(item => item.scope === scope && item.idempotencyKey === idempotencyKey);
      return record ? clone(record) : null;
    }),
    list: filter => serialize(async () => {
      await load();
      return records
        .filter(record => !filter?.scope || record.scope === filter.scope)
        .filter(record => !filter?.metadata || Object.entries(filter.metadata).every(([key, value]) => record.metadata?.[key] === value))
        .map(clone);
    }),
    close: () => pending,
  };
}
