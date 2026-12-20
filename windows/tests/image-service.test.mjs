import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createImageService, ImageServiceError } from "../server/image-generation/image-service.mjs";
import { createImageRunStore } from "../server/image-generation/image-run-store.mjs";

const store = {
  read: async () => ({
    revision: "config-1",
    defaultId: "cfg",
    configurations: [{
      id: "cfg", name: "Saved", baseUrl: "https://example.test/v1", groupKey: "secret",
      model: "gpt-image-2.5-flare", quality: "high",
    }],
  }),
};

test("one idempotency key submits once and the persisted run survives service recreation", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "negus-image-run-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const stateFile = path.join(root, "runs.json");
  let calls = 0;
  const createClient = () => ({
    generate: async request => {
      calls++;
      await new Promise(resolve => setTimeout(resolve, 20));
      return {
        model: request.model,
        outputs: [{ path: "/tmp/generated.png", saveState: "saved" }],
        usage: { input_tokens: 12, output_tokens: 34 },
        timings: { provider_response_ms: 20 },
      };
    },
  });
  const service = createImageService({ store, stateFile, createClient });
  const context = { scope: "test", idempotencyKey: "same-call", metadata: { source: "test" } };
  const [left, right] = await Promise.all([
    service.generate({ prompt: "one image" }, context),
    service.generate({ prompt: "one image" }, context),
  ]);
  assert.equal(calls, 1);
  assert.equal(left.runId, right.runId);
  assert.equal(left.model, "gpt-image-2.5-flare");
  assert.equal(left.quality, "high");
  const run = await service.getRun(left.runId);
  assert.equal(run.status, "succeeded");
  assert.equal(run.configurationRevision, "config-1");
  assert.deepEqual(run.usage, { input_tokens: 12, output_tokens: 34 });

  const restored = createImageService({ store, stateFile, createClient });
  const replayed = await restored.generate({ prompt: "one image" }, context);
  assert.equal(calls, 1);
  assert.equal(replayed.runId, left.runId);
});

test("an interrupted persisted run becomes unknown and is not submitted again", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "negus-image-restart-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const stateFile = path.join(root, "runs.json");
  await fs.writeFile(stateFile, JSON.stringify({
    version: 1,
    runs: [{
      runId: "interrupted", idempotencyKey: "retry-key", scope: "test:generate", operation: "generate",
      status: "generating", configurationId: "cfg", configurationRevision: "config-1",
      model: "gpt-image-2.5-flare", requestedModel: "gpt-image-2.5-flare", quality: "high",
      qualitySource: "configuration", size: "", resolution: "", n: 1, inputCount: 0, metadata: {},
      outputs: [], usage: null, timings: {}, warnings: [], error: null,
      createdAt: "2026-12-19T00:00:00.000Z", updatedAt: "2026-12-19T00:00:00.000Z",
    }],
  }));
  let calls = 0;
  const service = createImageService({
    store, stateFile,
    createClient: () => ({ generate: async () => { calls++; return { outputs: [{ path: "/tmp/nope" }] }; } }),
  });
  await assert.rejects(
    service.generate({ prompt: "resume" }, { scope: "test", idempotencyKey: "retry-key" }),
    error => error instanceof ImageServiceError && error.code === "result_unknown" && error.runId === "interrupted",
  );
  assert.equal(calls, 0);
  const normalized = await createImageRunStore({ stateFile }).get("interrupted");
  assert.equal(normalized.status, "unknown");
});

test("provider URL remains a partial result when local materialization failed", async t => {
  const service = createImageService({
    store,
    createClient: () => ({
      generate: async request => ({
        model: request.model,
        outputs: [{ url: "https://provider.example/result.png", saveState: "failed", saveError: "disk full" }],
      }),
    }),
  });
  const result = await service.generate({ prompt: "partial" });
  assert.equal(result.state, "partial");
  assert.equal(result.outputs[0].url, "https://provider.example/result.png");
  assert.match(result.warnings[0], /disk full/);
});
