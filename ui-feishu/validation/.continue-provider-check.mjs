import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { createCcSwitchConfigService } from "../../windows/server/models/cc-switch-config-service.mjs";
import { createFushengUsageService } from "../../windows/server/usage-monitor/fusheng-usage-service.mjs";
import { createModelProviderService } from "../../windows/server/models/model-provider-service.mjs";
import { createSystemRoutes } from "../../windows/server/http/system-routes.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const reviewOnly = process.argv.includes("--review-fixes");
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH
  || "/Users/hans/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  root,
  configFile: false,
  esbuild: { jsx: "automatic" },
  define: { __APP_BUILD_ID__: JSON.stringify("fixture-refresh") },
  resolve: { dedupe: ["react", "react-dom"] },
  server: { host: "127.0.0.1", port: 0, strictPort: false },
});
await vite.listen();
const address = vite.httpServer.address();
const base = `http://127.0.0.1:${address.port}`;
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH
  || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.setDefaultTimeout(8000);
const pageErrors = [];
page.on("pageerror", error => pageErrors.push(error.stack || error.message));
page.on("console", message => { if (message.type() === "error") pageErrors.push(message.text()); });

const stamp = "2026-11-19T02:00:00.000Z";
const threadId = "thread-refresh";
const calls = [];
const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "negus-config-browser-"));
const database = path.join(fixtureRoot, "cc-switch.db");
const sharedConfig = createCcSwitchConfigService({ database });
const rows = {};
for (const name of ["alpha", "vip", "grok", "empty", "unauthorized", "forbidden", "slow", "bad", "inuse", "same1", "same2"]) {
  rows[name] = (await sharedConfig.save({ name: name.startsWith("same") ? "同名" : name, baseUrl: `https://fushengyunsuan.cn/${name}`,
    model: name === "alpha" ? "gpt-6.1-sol" : name === "same1" ? "" : name === "grok" ? "grok-4.7" : `gpt-${name}`,
    apiKey: "synthetic-" + name })).id;
}
let catalog = ["gpt-6.1-sol", "gpt-extra"];
let price = 0.12;
let alphaError = false;
let alphaBusinessFailure = false;
let emptyBusinessFailure = false;
let nativeReads = 0;
let accountStatus = 401;
let delayedList;
let legacyBackend = false;
const isActive = id => id === 'ccswitch_' + rows.inuse;
const credentialsFile = path.join(fixtureRoot, "account.json");
await fs.writeFile(credentialsFile, JSON.stringify({ base_url: "https://fushengyunsuan.cn", user_id: 1, access_token: "synthetic-account" }));
const usage = createFushengUsageService({ credentialsFile, fetchImpl: async url => {
  if (new URL(url).pathname === "/api/pricing") return Response.json({ success: true, group_ratio: { vip: price, 临促分组: 0.10 } });
  if (new URL(url).pathname === "/api/token/") return Response.json({ data: [] }, { status: accountStatus });
  if (new URL(url).pathname === "/api/log/token") return Response.json({ success: true, data: [{ type: 2, group: "vip" }] });
  return Response.json({ data: { name: "not-a-group" } });
}});
const optionsForService = {
  projectRoot: fixtureRoot, sharedConfig,
  currentApiConfiguration: async () => ({ baseUrl: "https://fushengyunsuan.cn/vip", key: "synthetic-vip", name: "native" }),
  fetchModels: async url => {
    const name = new URL(url).pathname.split("/")[1];
    if (name === "vip") nativeReads++;
    if (name === "slow") throw new DOMException("fixture deadline", "TimeoutError");
    if (name === "bad") return Response.json({ data: [{}] });
    if ((name === "alpha" && alphaBusinessFailure) || (name === "empty" && emptyBusinessFailure)) {
      return Response.json({ success: false, error: "fixture", data: [] });
    }
    if (name === "unauthorized" || (name === "alpha" && alphaError)) return Response.json({}, { status: 401 });
    if (name === "forbidden") return Response.json({}, { status: 403 });
    const ids = name === "alpha" ? catalog : name === "same1" ? (reviewOnly ? ["gpt-5.6-terra"] : ["gpt-first", "gpt-second", ...(employeeModelPublished ? ["gpt-6.2-sol"] : [])])
      : name === "same2" ? ["gpt-same2"] : [];
    return Response.json({ data: ids.map(id => ({ id })) });
  },
};
const providers = createModelProviderService(optionsForService);
let systemRoutes = createSystemRoutes({ projectRoot: fixtureRoot, modelProviders: { ...providers, isInUse: isActive }, fushengUsage: usage });
const keyed = (name, model) => `ccswitch_${rows[name]}::${model}`;
const sourceModel = keyed("alpha", "gpt-6.1-sol");
const sessions = new Map();
let gate; let rejectSwitch; let copyCount = 0;
let failCopy = false;
let employeeMode = false;
let delayedEmployeeRefresh;
let employeeModelPublished = false;
let holdEmployeeSend;
let employeeFailure = false;
const employeeThread = "thread-employee";
const employeeBinding = "employee-conversation";
const scrollThread = "thread-scroll";
const scrollMessages = Array.from({ length: 20 }, (_, index) => ({
  id: "history-" + index, role: "assistant", text: "隔离历史 " + index + "\n\n" + "需要保持阅读位置的历史正文。".repeat(35),
  createdAt: new Date(Date.parse(stamp) + index * 1000).toISOString(),
}));
const summary = {
  threadId, source: "codex", sourceRevision: "r1", title: "刷新测试", cwd: "/fixture",
  updatedAt: stamp, messageCount: 1, latestUser: "", latestAssistant: "历史旧模型回复",
  latestMessage: "历史旧模型回复", model: sourceModel,
};
sessions.set(threadId, summary);
const executionStatus = { type: "execution_status", threadId, turnId: "", phase: "idle",
  active: false, activities: [], startedAt: null, label: "", detail: "", commentary: "", updatedAt: stamp };
const contextStatus = { type: "context_status", threadId, model: sourceModel,
  reasoningEffort: "high", phase: "idle", message: "", updatedAt: stamp, autoCompactThreshold: 80 };

await page.addInitScript(() => {
  const sources = [];
  window.EventSource = class {
    static CLOSED = 2;
    readyState = 1;
    constructor() { sources.push(this); setTimeout(() => this.onopen?.(), 0); }
    close() { this.readyState = 2; }
  };
  window.fixtureEvent = event => sources.forEach(source => source.onmessage?.({ data: JSON.stringify(event) }));
});
await page.route("**/api/**", async route => {
  const request = route.request();
  const url = new URL(request.url());
  if (!url.pathname.startsWith("/api/")) return route.continue();
  const body = request.method() === "POST" && request.headers()["content-type"]?.includes("application/json") ? request.postDataJSON() : null;
  calls.push({ path: url.pathname, method: request.method(), query: url.search, body });
  const safeReply = (json, status = 200) => route.fulfill({ json, status });
  if (legacyBackend && ["/api/model-channels/catalog", "/api/model-defaults/selection"].includes(url.pathname)) {
    return safeReply({ error: "旧版后端无此接口" }, 404);
  }
  if (url.pathname.startsWith("/api/model-channels") || url.pathname.startsWith("/api/model-defaults")) {
    if (employeeMode && body?.action === "refresh" && delayedEmployeeRefresh) {
      delayedEmployeeRefresh.started.resolve();
      await delayedEmployeeRefresh.release.promise;
      delayedEmployeeRefresh = undefined;
    }
    let payload, status;
    const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), { method: request.method() });
    const res = { setHeader() {}, writeHead(value) { status = value; }, end(value) { payload = JSON.parse(value); } };
    try {
      await systemRoutes(req, res, url);
      return safeReply(payload, status);
    } catch (error) { return safeReply({ error: error.message }, error.statusCode || 500); }
  }
  if (url.pathname === "/api/project") return safeReply({ name: "刷新项目", root: "/fixture", mode: "interactive" });
  if (url.pathname === "/api/project-directory") return safeReply({ projects: employeeMode ? [{
    id: "fixture-employee", kind: "employee", employeeId: "fixture-employee", name: "隔离员工", root: "/fixture",
    mainThreadId: employeeThread, mainConversationId: employeeBinding,
    conversations: [{ threadId: employeeThread, id: employeeThread, main: true, conversationId: employeeBinding, title: "隔离员工" }],
  }] : [] });
  if (url.pathname === "/api/employee/session") return safeReply({ threadId: employeeThread, conversationId: employeeBinding, status: executionStatus });
  if (url.pathname === "/api/sessions") return safeReply([...sessions.values()]);
  if (url.pathname === "/api/session" && request.method() === "GET") {
    const id = url.searchParams.get("threadId") || threadId;
    const entry = sessions.get(id) || summary;
    return safeReply({ session: { ...entry, messages: id === scrollThread ? scrollMessages : [{ id: "history", role: "assistant", text: "历史旧模型回复", createdAt: stamp }] },
      sourceRevision: "r1", context: { ...contextStatus, threadId: id, model: entry.model }, status: { ...executionStatus, threadId: id }, goal: null, queue: [], input: null });
  }
  if (url.pathname === "/api/models") {
    const response = await providers.listModels([]);
    if (delayedList && !delayedList.started) {
      delayedList.started = true;
      delayedList.captured.resolve();
      await delayedList.release.promise;
    }
    return safeReply(response);
  }
  if (url.pathname === "/api/session/provider-copy") {
    if (failCopy) { failCopy = false; return safeReply({ error: "隔离复制失败" }, 409); }
    copyCount++;
    const id = "thread-copy-" + copyCount;
    const session = { ...summary, threadId: id, title: "复制对话", model: body.model };
    sessions.set(id, session);
    return safeReply({ session, model: body.model, modelProvider: body.model.split("::")[0], reasoningEffort: body.reasoningEffort });
  }
  if (url.pathname === "/api/uploads") return safeReply({ id: "fixture-file", name: "evidence.txt", mimeType: "text/plain", size: 5, url: "/fixture-file" });
  if (url.pathname === "/api/group/rooms") return route.fulfill({ json: { rooms: [] } });
  if (url.pathname === "/api/session/model") {
    if (body.continueSubmission) {
      if (gate) await gate.promise;
      if (rejectSwitch) return safeReply({ error:"隔离切换失败" }, 409);
      return safeReply({threadId:body.threadId, switched:true, model: body.model, modelProvider:body.model.split("::")[0],reasoningEffort:body.reasoningEffort});
    }
    return route.fulfill({ json: { threadId: body.threadId, model: body.model, modelProvider: body.model.split("::")[0], reasoningEffort: body.reasoningEffort || "" } });
  }
  if (url.pathname === "/api/session/message") {
    if (employeeMode && body.threadId === employeeThread) {
      if (holdEmployeeSend) await holdEmployeeSend.promise;
      if (employeeFailure) {
        employeeFailure = false;
        return safeReply({ error: "隔离员工切换失败" }, 502);
      }
    }
    return route.fulfill({ json: { threadId: body.threadId, turnId: "fixture-turn", status: "accepted" } });
  }
  return route.fulfill({ json: {} });
});

const settings = page.getByRole("dialog", { name: "模型设置" });
const openModels = async () => {
  if (!await settings.isVisible()) await page.locator('.chat-composer button[aria-haspopup="dialog"]:visible').first().click();
  await settings.waitFor();
};
const options = () => settings.getByLabel("切换模型").locator("option").allTextContents();
const choose = (model) => settings.getByLabel("切换模型").selectOption(model);
const pencil = () => settings.getByRole("button", { name: "编辑配置" }).click();
const manager = page.locator("dialog[open]").filter({ has: page.getByRole("heading", { name: "配置", exact: true }) });
const draft = page.locator(".chat-composer textarea:visible");

try {
 for (const emp of [false,true]) {
  employeeMode=emp;
  const id=emp?employeeThread:threadId;
  if(emp) sessions.set(id,{...summary,threadId:id,conversationId:employeeBinding,conversationKind:'direct',modelProviderId:'ccswitch_'+rows.alpha});
  await providers.refreshProviderModels("ccswitch_"+rows.same2);
  await page.goto(base+'/?thread='+id+(emp?'&agent=fixture-employee&conversationId='+employeeBinding:''));
  await page.locator("article").getByText("历史旧模型回复",{exact:true}).waitFor();
  await openModels();
  await settings.getByLabel("配置",{exact:true}).selectOption("ccswitch_"+rows.same2);
  await page.locator('.chat-composer button[aria-haspopup="dialog"]:visible').first().click();
  await draft.fill("原会话接续"+id);
  gate=Promise.withResolvers();rejectSwitch=true;employeeFailure=emp;holdEmployeeSend=emp?gate:null;
  await draft.press("Enter");
  if(!emp) await page.getByRole("button",{name:"继续当前会话",exact:true}).click();
  await page.getByText(/正在切换至/).waitFor(); gate.resolve();
  await page.getByText("模型切换失败",{exact:true}).waitFor();
  rejectSwitch=false;gate=null;holdEmployeeSend=null;
  await page.getByRole("button",{name:"重新确认指令"}).last().click();
  await page.getByText(/已切换至/).waitFor();
  assert.equal(copyCount,0);
  console.log(await page.getByText("原会话接续"+id,{exact:true}).evaluateAll(es=>es.map(e=>[e.tagName,e.className]))); assert.equal(await page.getByRole("region",{name:"真实项目对话"}).getByText("原会话接续"+id,{exact:true}).count(),1);
  assert.ok(calls.some(c=>c.path==="/api/session/message"&&c.body?.threadId===id));
  console.log("PASS",emp?"employee":"ordinary","switching/failure/retry/success: same chat, one bubble");
 }
} finally {await browser.close();await vite.close();providers.close();await fs.rm(fixtureRoot,{recursive:true,force:true});}
