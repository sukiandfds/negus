import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createHappyEveringImageClient } from "../server/image-generation/happyevering-client.mjs";

const pngBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const pngBuffer = Buffer.from(pngBase64, "base64");
const pngWithDimensions = (width, height) => {
  const buffer = Buffer.from(pngBuffer);
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
};

const temporaryRoot = async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "negus-image-mcp-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
};

const readRequestBody = (request) => new Promise((resolve, reject) => {
  const chunks = [];
  request.on("data", (chunk) => chunks.push(chunk));
  request.on("end", () => resolve(Buffer.concat(chunks)));
  request.on("error", reject);
});

const mockServer = async (t, handler) => {
  const server = http.createServer((request, response) => {
    Promise.resolve(handler(request, response)).catch((error) => {
      response.writeHead(500, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: { message: error.message } }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  return `http://127.0.0.1:${address.port}/v1`;
};

test("receives Base64 image data in one generation request without polling", async (t) => {
  const outputDirectory = await temporaryRoot(t);
  const requests = [];
  const baseUrl = await mockServer(t, async (request, response) => {
    const body = JSON.parse((await readRequestBody(request)).toString("utf8"));
    requests.push(body);
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ data: [{ b64_json: pngBase64 }], usage: { total_tokens: 12 } }));
  });
  const client = createHappyEveringImageClient({
    apiKey: "test-key",
    baseUrl,
    outputDirectory,
    timeoutMs: 5_000,
  });
  const result = await client.generate({ prompt: "a minimal test image", size: "1:1" });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].async, undefined);
  assert.equal(requests[0].stream, undefined);
  assert.equal(requests[0].response_format, "b64_json");
  assert.equal(result.outputs[0].width, 1);
  assert.equal(result.outputs[0].height, 1);
  assert.equal(path.extname(result.outputs[0].path), ".png");
  assert.deepEqual(await fs.readFile(result.outputs[0].path), pngBuffer);
});

test("returns complete Base64 JSON without waiting for the connection to close", async (t) => {
  const outputDirectory = await temporaryRoot(t);
  let cancelled = false;
  const responseBody = JSON.stringify({ data: [{ b64_json: pngBase64 }] });
  const fetchImpl = async () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(responseBody));
    },
    cancel() {
      cancelled = true;
    },
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  const client = createHappyEveringImageClient({
    apiKey: "test-key",
    baseUrl: "https://example.test/v1",
    outputDirectory,
    timeoutMs: 5_000,
    fetchImpl,
  });
  const result = await client.generate({ prompt: "complete before EOF" });
  assert.equal(cancelled, true);
  assert.deepEqual(await fs.readFile(result.outputs[0].path), pngBuffer);
});

test("uploads multiple references and a PNG mask as multipart edit data", async (t) => {
  const root = await temporaryRoot(t);
  const first = path.join(root, "first.png");
  const second = path.join(root, "second.png");
  const mask = path.join(root, "mask.png");
  await Promise.all([first, second, mask].map((file) => fs.writeFile(file, pngBuffer)));
  let multipartText = "";
  const baseUrl = await mockServer(t, async (request, response) => {
    assert.match(request.headers["content-type"], /^multipart\/form-data; boundary=/u);
    multipartText = (await readRequestBody(request)).toString("latin1");
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ data: [{ b64_json: pngBase64 }] }));
  });
  const client = createHappyEveringImageClient({ apiKey: "test-key", baseUrl, outputDirectory: root, timeoutMs: 5_000 });
  const result = await client.edit({ prompt: "combine the references", imagePaths: [first, second], maskPath: mask });
  assert.equal((multipartText.match(/name="image"/gu) || []).length, 2);
  assert.match(multipartText, /name="mask"/u);
  assert.doesNotMatch(multipartText, /name="async"/u);
  assert.doesNotMatch(multipartText, /name="stream"/u);
  assert.match(multipartText, /name="response_format"\r\n\r\nb64_json/u);
  assert.equal(result.outputs.length, 1);
});

test("keeps reference images in their original order, including duplicates", async (t) => {
  const root = await temporaryRoot(t);
  const files = ["first.png", "second.png", "third.png"].map((name) => path.join(root, name));
  await Promise.all(files.map((file) => fs.writeFile(file, pngBuffer)));
  let multipartText = "";
  const baseUrl = await mockServer(t, async (request, response) => {
    multipartText = (await readRequestBody(request)).toString("latin1");
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ data: [{ b64_json: pngBase64 }] }));
  });
  const client = createHappyEveringImageClient({ apiKey: "test-key", baseUrl, outputDirectory: root, timeoutMs: 5_000 });
  await client.edit({ prompt: "keep attachment order", imagePaths: [files[1], files[0], files[2], files[0]] });
  const uploadedNames = [...multipartText.matchAll(/name="image"; filename="([^"]+)"/gu)].map((match) => match[1]);
  assert.deepEqual(uploadedNames, ["second.png", "first.png", "third.png", "first.png"]);
});

test("uses explicit size instead of inspecting the requested reference ratio", async (t) => {
  const root = await temporaryRoot(t);
  const reference = path.join(root, "not-an-image.bin");
  await fs.writeFile(reference, "not an image");
  let multipartText = "";
  const baseUrl = await mockServer(t, async (request, response) => {
    multipartText = (await readRequestBody(request)).toString("latin1");
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ data: [{ b64_json: pngBase64 }] }));
  });
  const client = createHappyEveringImageClient({ apiKey: "test-key", baseUrl, outputDirectory: root, timeoutMs: 5_000 });
  await client.edit({
    prompt: "explicit ratio wins",
    imagePaths: [reference],
    size: "16:9",
    aspectSourceImageIndex: 1,
  });
  assert.match(multipartText, /name="size"\r\n\r\n16:9/u);
});

test("derives size only from the explicitly selected one-based reference", async (t) => {
  const root = await temporaryRoot(t);
  const files = ["wide.png", "square.png", "portrait.png"].map((name) => path.join(root, name));
  await Promise.all([
    fs.writeFile(files[0], pngWithDimensions(160, 90)),
    fs.writeFile(files[1], pngWithDimensions(100, 100)),
    fs.writeFile(files[2], pngWithDimensions(200, 300)),
  ]);
  let multipartText = "";
  const baseUrl = await mockServer(t, async (request, response) => {
    multipartText = (await readRequestBody(request)).toString("latin1");
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ data: [{ b64_json: pngBase64 }] }));
  });
  const client = createHappyEveringImageClient({ apiKey: "test-key", baseUrl, outputDirectory: root, timeoutMs: 5_000 });
  await client.edit({ prompt: "preserve image three ratio", imagePaths: files, aspectSourceImageIndex: 3 });
  assert.match(multipartText, /name="size"\r\n\r\n2:3/u);
  assert.doesNotMatch(multipartText, /aspect_source_image_index/u);
});

test("retains the configured default when no ratio instruction is supplied", async (t) => {
  const root = await temporaryRoot(t);
  const reference = path.join(root, "reference.png");
  await fs.writeFile(reference, pngWithDimensions(160, 90));
  let multipartText = "";
  const baseUrl = await mockServer(t, async (request, response) => {
    multipartText = (await readRequestBody(request)).toString("latin1");
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ data: [{ b64_json: pngBase64 }] }));
  });
  const client = createHappyEveringImageClient({
    apiKey: "test-key",
    baseUrl,
    defaultSize: "1024x1024",
    outputDirectory: root,
    timeoutMs: 5_000,
  });
  await client.edit({ prompt: "use defaults", imagePaths: [reference] });
  assert.match(multipartText, /name="size"\r\n\r\n1024x1024/u);
});

test("rejects an unexpected asynchronous response instead of polling", async (t) => {
  const root = await temporaryRoot(t);
  let requests = 0;
  const baseUrl = await mockServer(t, async (request, response) => {
    requests += 1;
    await readRequestBody(request);
    response.writeHead(202, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ task_id: "img-unexpected" }));
  });
  const client = createHappyEveringImageClient({ apiKey: "test-key", baseUrl, outputDirectory: root, timeoutMs: 5_000 });
  await assert.rejects(client.generate({ prompt: "do not poll" }), /unexpected asynchronous task/u);
  assert.equal(requests, 1);
});

test("downloads URL results and uses the detected image extension", async (t) => {
  const root = await temporaryRoot(t);
  let origin = "";
  const baseUrl = await mockServer(t, async (request, response) => {
    if (request.url === "/image") {
      response.writeHead(200, { "Content-Type": "image/png" });
      response.end(pngBuffer);
      return;
    }
    await readRequestBody(request);
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ data: [{ url: `${origin}/image` }] }));
  });
  origin = baseUrl.replace(/\/v1$/u, "");
  const client = createHappyEveringImageClient({ apiKey: "test-key", baseUrl, outputDirectory: root, timeoutMs: 5_000 });
  const result = await client.generate({ prompt: "URL response", outputName: "wrong-extension.jpg" });
  assert.equal(path.basename(result.outputs[0].path), "wrong-extension.png");
});

test("returns provider errors without leaking the API key", async (t) => {
  const root = await temporaryRoot(t);
  const baseUrl = await mockServer(t, async (request, response) => {
    await readRequestBody(request);
    response.writeHead(400, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: { code: "content_policy", message: "request rejected" } }));
  });
  const client = createHappyEveringImageClient({ apiKey: "secret-test-key", baseUrl, outputDirectory: root, timeoutMs: 5_000 });
  await assert.rejects(
    client.generate({ prompt: "rejected request" }),
    (error) => error.message.includes("content_policy") && !error.message.includes("secret-test-key"),
  );
});
