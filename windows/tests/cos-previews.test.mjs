import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import sharp from "sharp";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { externalRoutes } from "../server/external-assistant/routes.mjs";
import { createAcceptanceWorkspace } from "./fixtures/acceptance-workspace.mjs";
import { toolCall } from "./fixtures/mcp-call.mjs";
import { createMediaService } from "../server/media/media-service.mjs";
import { createCosAttachments } from "../server/media/cos-attachments.mjs";
import { createMediaRoutes } from "../server/media/routes.mjs";
import { authorized } from "../server/http/access-control.mjs";

async function web(t, media) {
  const token = randomUUID();
  const route = createMediaRoutes(media);
  const server = createServer((req, res) => {
    if (!authorized(req, token)) return res.writeHead(401).end();
    return route(req, res, new URL(req.url, "http://localhost"));
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  return (path, options = {}, auth = true) => fetch("http://127.0.0.1:" + server.address().port + path, {
    ...options, headers: { ...options.headers, cookie: auth ? "codex_demo_token=" + token : "" },
  });
}

test("private preview plan, cache, expiry, local fallback and original", async t => {
  const root = await mkdtemp(join(tmpdir(), "cos-previews-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const origin = "https://example.org";
  const cos = createCosAttachments({ origin, bucket: "example-123", region: "ap-shanghai",
    secretId: randomUUID(), secretKey: randomUUID() });
  const objects = new Map();
  let uploadsStarted = 0;
  let release;
  const gate = new Promise(done => { release = done; });
  cos.putPreview = async (key, data) => { uploadsStarted++; await gate; objects.set(key, data); };
  const uploadRoot = join(root, "uploads");
  const media = createMediaService({ uploadRoot, cos });
  const get = await web(t, media);
  const bytes = await sharp({create:{width:2304,height:1000,channels:3,background:"red"}}).png().toBuffer();
  const row = await media.store(bytes, {name:"sample.png"});
  const plan = (from = origin, auth = true) => get("/api/media/previews", {
    method:"POST", headers:{origin:from}, body:JSON.stringify({ids:[row.id]}),
  }, auth);
  assert.equal((await plan(origin,false)).status,401);
  assert.deepEqual(await (await plan("https://other.example")).json(),{});
  assert.deepEqual(await readdir(root), ["uploads"]);
  assert.equal(uploadsStarted,0);
  assert.deepEqual((await (await plan()).json())[row.id],{warming:true});
  for (let n=0; n<100 && !uploadsStarted; n++) await delay(20);
  assert.equal(uploadsStarted,1);
  const thumbnail = Buffer.from(await (await get(row.url+"&preview=1")).arrayBuffer());
  assert.equal((await sharp(thumbnail).metadata()).width,320);
  release();
  for (let n=0; n<100 && objects.size<2; n++) await delay(20);
  const response = await plan();
  assert.match(response.headers.get("cache-control"),/no-store/);
  const links = (await response.json())[row.id];
  const url = new URL(links.display);
  assert.equal(url.host,"example-123.cos.ap-shanghai.myqcloud.com");
  assert.ok(url.searchParams.get("q-signature"));
  assert.deepEqual(objects.get(new URL(links.thumbnail).pathname.slice(14)),thumbnail);
  const save = await get(row.url+"&preview=display&save=1");
  assert.equal(save.headers.get("content-type"),"image/webp");
  const display = Buffer.from(await save.arrayBuffer());
  assert.equal((await sharp(display).metadata()).width,2048);
  assert.deepEqual(objects.get(url.pathname.slice(14)),display);
  assert.deepEqual(Buffer.from(await (await get(row.url+"&download=1")).arrayBuffer()),bytes);
  assert.deepEqual(media.previewLinks([row.id])[row.id],links);
  const future = Date.now()+901000;
  t.mock.method(Date,"now",()=>future);
  assert.notEqual(media.previewLinks([row.id])[row.id].display,links.display);
  assert.equal(objects.size,2);
  assert.doesNotMatch(JSON.stringify(media.resolveMany([row.id])),/q-signature/);
});

test("MCP message export and web preview serve identical WebP bytes", async t => {
  const f = await createAcceptanceWorkspace();
  const {projectId: project, ids, media} = f;
  const get = await web(t,media);
  const server = externalRoutes(f).runtimeServer(async()=>({
    actor:"fixture-assistant",id:"test-client",runtime:true,revision:"1",nativeTools:true,threadIds:[ids.thread],
  }));
  const client = new Client({name:"preview-check",version:"1"});
  t.after(async()=>{await client.close();await server.close();await f.close();});
  const [left,right] = InMemoryTransport.createLinkedPair();
  await server.connect(left);
  await client.connect(right);
  async function call(name,args) {
    const result = await client.callTool(toolCall(name,{project,...args}));
    assert.ok(!result.isError,result.content[0].text.slice(0,100));
    return JSON.parse(result.content[0].text);
  }
  const thread = ids.thread;
  const message = (await call("message_list",{thread})).messages.find(m=>m.role==="assistant").id;
  for (const format of ["webp","original"]) {
    const output = await call("message_file_get",{thread,message,format,file:ids.image,requestId:randomUUID()});
    const data = await call("file_read",{file:output.file});
    const response = await get("/api/media/"+ids.image+(format==="webp"?"?preview=display":"?download=1"));
    assert.deepEqual(Buffer.from(data.content,"base64"),Buffer.from(await response.arrayBuffer()));
  }
});


test('reading historical references does no image work and first media access serves the same ID', async t => {
  const { writeFile } = await import('node:fs/promises');
  const fs = (await import('node:fs')).default;
  const root = await mkdtemp(join(tmpdir(), 'lazy-media-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const path = join(root,'photo.png');
  const bytes = await sharp({create:{width:600,height:300,channels:3,background:'blue'}}).png().toBuffer();
  await writeFile(path,bytes);
  let uploads = 0;
  const media = createMediaService({uploadRoot:join(root,'uploads'),cos:{putPreview:async()=>{uploads++}}});
  const get = await web(t,media);
  const stat = t.mock.method(fs,'statSync');
  const read = t.mock.method(fs,'readFileSync');
  const ref = media.reference(path);
  assert.deepEqual(media.reference(path),ref);
  for (const spy of [stat,read]) {
    assert.equal(spy.mock.calls.filter(call=>call.arguments[0]===path).length,0);
    spy.mock.restore();
  }
  assert.deepEqual(await readdir(root),['photo.png']);
  assert.equal(uploads,0);
  const preview = await get(ref.url+'?preview=1');
  assert.equal(preview.status,200);
  assert.equal((await sharp(Buffer.from(await preview.arrayBuffer())).metadata()).width,320);
  assert.equal(media.resolveMany([ref.id])[0].width,600);
  assert.deepEqual(Buffer.from(await (await get(ref.url)).arrayBuffer()),bytes);
});
