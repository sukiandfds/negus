import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import {
  createImageSettingsStore,
  defaultBaseUrl,
  defaultFastModel,
} from "../server/image-generation/image-settings.mjs";
import { createImageService, ImageServiceError } from "../server/image-generation/image-service.mjs";
import { createImageSettingsRoutes } from "../server/image-generation/routes.mjs";

const setup = async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "negus-image-settings-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { root, store: createImageSettingsStore(path.join(root, "settings.json")) };
};
const credentials = {
  name: "Example", baseUrl: "https://example.test/v1", model: "custom-image", quality: "high",
  userKeyMode: "replace", userKey: "account-private", groupKeyMode: "replace", groupKey: "image-private",
};
const output = (request, directory = "/tmp/out") => ({
  model: request.model, quality: request.quality,
  outputs: [{ path: path.join(directory, "image.png"), saveState: "saved" }],
});

test("settings persist model and default quality, redact secrets and reject invalid quality", async t => {
  const { store } = await setup(t);
  let result = await store.mutate({ revision: "", ...credentials });
  const originalId = result.configurations[0].id;
  assert.equal(result.configurations[0].quality, "high");
  assert.equal(result.configurations[0].hasUserKey, true);
  assert.doesNotMatch(JSON.stringify(result), /account-private|image-private/);
  result = await store.mutate({ revision: result.revision, sourceId: originalId, name: "Copy" });
  assert.equal(result.configurations[1].quality, "high");
  await assert.rejects(store.mutate({ revision: result.revision, id: originalId, quality: "ultra" }), /默认质量/);
  await assert.rejects(store.mutate({ revision: "old", id: originalId }), { statusCode: 409 });
});

test("next call reads changed credentials, saved model and saved quality; resolution mapping stays in one service", async t => {
  const { store } = await setup(t);
  let saved = await store.mutate({ revision: "", ...credentials });
  const calls = [];
  const client = createImageService({
    store,
    createClient: () => ({
      generate: request => { calls.push(request); return output(request); },
      edit: request => { calls.push(request); return output(request); },
    }),
  });
  await client.generate({ prompt: "one" });
  assert.equal(calls[0].model, "custom-image");
  assert.equal(calls[0].quality, "high");
  saved = await store.mutate({
    revision: saved.revision, id: saved.defaultId, model: "gpt-image-2-2k", quality: "medium", groupKeyMode: "replace", groupKey: "new-key",
  });
  await client.generate({ prompt: "two" });
  assert.equal(calls[1].model, "gpt-image-2-2k");
  assert.equal(calls[1].quality, "medium");
  await client.edit({ prompt: "edit", resolution: "4K", image_paths: ["/tmp/reference.png"] });
  assert.equal(calls[2].model, "gpt-image-2-4k");
  assert.equal(calls[2].quality, "medium");
  await store.mutate({ revision: saved.revision, action: "delete", id: saved.defaultId });
  await assert.rejects(client.generate({ prompt: "three" }), error => error instanceof ImageServiceError && error.code === "configuration_missing");
  assert.equal(calls.length, 3);
});

test("saved model wins over environment defaults; only explicit request overrides are accepted", async t => {
  const previous = process.env.NEGUS_FAST_IMAGE_MODEL;
  process.env.NEGUS_FAST_IMAGE_MODEL = "hidden-environment-model";
  t.after(() => {
    if (previous === undefined) delete process.env.NEGUS_FAST_IMAGE_MODEL;
    else process.env.NEGUS_FAST_IMAGE_MODEL = previous;
  });
  const entry = { id: "saved", name: "Saved", baseUrl: defaultBaseUrl, groupKey: "test", model: "gpt-image-2.5-sunburst", quality: "" };
  const store = { read: async () => ({ revision: "r1", defaultId: entry.id, configurations: [entry] }) };
  const seen = [];
  const client = createImageService({
    store,
    createClient: () => ({ generate: request => { seen.push(request); return output(request); } }),
  });
  assert.equal(await client.defaultModel(), "gpt-image-2.5-sunburst");
  await client.generate({ prompt: "saved" });
  assert.equal(seen[0].model, "gpt-image-2.5-sunburst");
  assert.equal(seen[0].quality, "max");
  await client.generate({ prompt: "explicit", model: "gpt-image-2.5-flare", quality: "low" });
  assert.equal(seen[1].model, "gpt-image-2.5-flare");
  assert.equal(seen[1].quality, "low");
  assert.notEqual(seen[0].model, defaultFastModel === "gpt-image-2.5-flare" ? "hidden-environment-model" : defaultFastModel);
});

test("latest model policy is used only when the caller explicitly requests it", async t => {
  const entry = { id: "saved", baseUrl: "https://example.test/v1", groupKey: "test", model: "saved-model", quality: "high" };
  const store = { read: async () => ({ revision: "r1", defaultId: entry.id, configurations: [entry] }) };
  const seen = [];
  const client = createImageService({
    store,
    createClient: () => ({ generate: request => { seen.push(request); return output(request); } }),
    createCatalog: () => ({ listModels: async () => ["newest-model", "older-model"] }),
  });
  await client.generate({ prompt: "saved" });
  await client.generate({ prompt: "latest", model_policy: "latest" });
  assert.equal(seen[0].model, "saved-model");
  assert.equal(seen[1].model, "newest-model");
});

test("query uses only group key, rejects endpoint credential reuse, and never generates an image", async t => {
  const { store, root } = await setup(t);
  const saved = await store.mutate({ revision: "", ...credentials });
  const draft = { id: saved.defaultId, groupKeyMode: "keep" };
  const requests = [];
  const route = createImageSettingsRoutes({
    projectRoot: root, store,
    fetchImpl: async (url, init) => { requests.push({ url, init }); return Response.json({ data: [{ id: "image-a" }, { id: "image-a" }, { id: "other-model" }] }); },
    createClient: () => { throw new Error("Must not generate during model discovery"); },
  });
  const response = { setHeader() {}, writeHead() {}, end(value) { this.body = JSON.parse(value); } };
  const call = input => route(Object.assign(Readable.from([Buffer.from(JSON.stringify(input))]), { method: "POST" }), response, new URL("http://localhost/api/settings/image-generation"));
  await call({ ...draft, action: "discover" });
  assert.deepEqual(response.body.models, ["image-a", "other-model"]);
  assert.equal(requests[0].init.headers.Authorization, "Bearer image-private");
  assert.equal(requests[0].init.redirect, "error");
  assert.doesNotMatch(JSON.stringify(requests), /account-private/);
  await assert.rejects(call({ ...draft, baseUrl: "https://other.test/v1", action: "discover" }), /重新填写/);
  assert.equal(requests.length, 1);
});

test("Sunburst edit retains reference aspect at the saved resolution", async t => {
  const { store, root } = await setup(t);
  await store.mutate({ revision: "", ...credentials, model: "gpt-image-2.5-sunburst", quality: "" });
  const buffer = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  buffer.writeUInt32BE(160, 16); buffer.writeUInt32BE(90, 20);
  const reference = path.join(root, "reference.png"); await fs.writeFile(reference, buffer);
  let sent;
  const client = createImageService({
    store,
    createClient: () => ({ edit: request => { sent = request; return output(request); } }),
  });
  await client.edit({ prompt: "edit", resolution: "4K", image_paths: [reference] });
  assert.equal(sent.size, "3840x2160");
  assert.equal(sent.model, "gpt-image-2.5-sunburst");
});

test("only an explicit unavailable-model response queries candidates, and no automatic retry occurs", async t => {
  const { store } = await setup(t);
  await store.mutate({ revision: "", ...credentials });
  let queries = 0, attempts = 0, failure;
  const submit = async request => {
    attempts++;
    if (failure) throw failure;
    return output(request);
  };
  const client = createImageService({
    store,
    createClient: () => ({ edit: submit, generate: submit }),
    createCatalog: () => ({ listModels: async () => { queries++; return ["alternative"]; } }),
  });
  await client.generate({ prompt: "one" });
  await client.edit({ prompt: "two", image_paths: ["/tmp/a.png"] });
  failure = new Error("timeout");
  await assert.rejects(client.edit({ prompt: "three", image_paths: ["/tmp/a.png"] }), error => error.code === "result_unknown");
  assert.equal(queries, 0);
  failure = Object.assign(new Error("model not found"), { imageModelUnavailable: true });
  await assert.rejects(client.generate({ prompt: "four" }), error => error.code === "model_unavailable" && error.availableModels?.[0] === "alternative");
  assert.equal(queries, 1);
  assert.equal(attempts, 4);
});

test("corrupt configuration fails closed and is never replaced", async t => {
  const { root } = await setup(t);
  await fs.writeFile(path.join(root, "settings.json"), "broken");
  const store = createImageSettingsStore(path.join(root, "settings.json"));
  await assert.rejects(store.mutate({ revision: "", ...credentials }), /读取失败/);
  assert.equal(await fs.readFile(path.join(root, "settings.json"), "utf8"), "broken");
});
