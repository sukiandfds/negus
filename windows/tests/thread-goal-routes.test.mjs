import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { z } from "zod";
import { registerConversationTools } from "../server/external-assistant/conversation-tools.mjs";
import { createConversationRoutes as createRoutes } from "../server/conversations/routes/conversation-routes.mjs";
const createConversationRoutes = options => createRoutes({
  followUpQueue: { withThreadLock: (_, run) => run() }, execution: {}, ...options,
});
const call = async (route, pathname, body, method = "POST") => {
 const request = Readable.from([Buffer.from(JSON.stringify(body))]); request.method = method;
 const response = { status: 0, body: "", writeHead(status) { this.status=status; }, end(body) { this.body=body; } };
 await route(request, response, new URL("http://localhost"+pathname)); return response;
};
test("native goal creation resolves attachments without sending a model message", async () => {
 const calls = [];
 const route = createConversationRoutes({ projectRoot: process.cwd(),
  conversations: { setGoal: async (...args) => { calls.push(args); return { goal: { status: "active" } }; } },
  media: { resolveMany: ids => ids?.length ? [{ id:"f", name:"notes.txt", path:"D:/uploads/notes.txt" }] : [] },
 });
 const result = await call(route,"/api/session/goal",{ threadId:"t", objective:"Read notes", status:"active", attachmentIds:["f"] });
 assert.equal(result.status,200);
 assert.deepEqual(calls,[["t",{objective:"Read notes\n\nReferenced pasted text files:\n- pasted text file: D:/uploads/notes.txt. Read this file before continuing.",status:"active",tokenBudget:undefined}]]);
});
test("stop pauses the native goal before interrupting its turn", async () => {
 const calls=[];
 const route=createConversationRoutes({ projectRoot: process.cwd(), conversations:{
  getGoal:async()=>({goal:{status:"active"}}),
  setGoal:async(id,patch)=>calls.push(["pause",id,patch]),
  interrupt:async(...args)=>calls.push(["interrupt",...args]),
 },execution:{getStatus:()=>({active:true,turnId:"turn"})}});
 const result=await call(route,"/api/session/interrupt",{threadId:"t"});
 assert.equal(result.status,202);
 assert.deepEqual(calls,[["pause","t",{status:"paused"}],["interrupt","t","turn"]]);
});
test("a failed goal pause still interrupts the current turn and reports the failure", async () => {
 let interrupted=false;
 const route=createConversationRoutes({ projectRoot: process.cwd(), conversations:{
  getGoal:async()=>({goal:{status:"active"}}),setGoal:async()=>{throw Error("pause failed");},
  interrupt:async()=>{interrupted=true;},
 },execution:{getStatus:()=>({active:true,turnId:"turn"})}});
 const response = await call(route,"/api/session/interrupt",{threadId:"t"});
 assert.equal(response.status,202);
 assert.match(JSON.parse(response.body).goalWarning,/目标暂停请求出错/);
 assert.equal(interrupted,true);
});

test("stop also pauses an active goal between turns", async () => {
 let paused=false;
 const route=createConversationRoutes({ projectRoot: process.cwd(), conversations:{
  getGoal:async()=>({goal:{status:"active"}}),
  setGoal:async()=>{paused=true;},
 },execution:{getStatus:()=>({active:false,turnId:null})}});
 assert.equal((await call(route,"/api/session/interrupt",{threadId:"t"})).status,202);
 assert.equal(paused,true);
});
test("employee goal controls use the employee runtime, never the ordinary provider", async () => {
 const binding={conversationId:"employee:1",runtimeSessionId:"employee-thread",conversationKind:"direct",agentId:"developer"};
 const calls=[];
 const route=createConversationRoutes({ projectRoot: process.cwd(),
  conversations:{setGoal:async()=>{throw Error("wrong runtime");}},
  agentConversationStore:{findByRuntimeSession:()=>binding,resolve:async()=>binding},
  employeeRuntime:{supportsEmployee:()=>true,ownsConversation:()=>true,setGoal:async(...args)=>{calls.push(args);return {goal:{status:"active"}};}},
  media:{resolveMany:()=>[]},
 });
 const result=await call(route,"/api/session/goal",{threadId:"employee-thread",conversationId:"employee:1",objective:"Employee goal",status:"active"});
 assert.equal(result.status,200);
 assert.equal(calls[0][0],"employee-thread");
});

for (const [input, patch, reason, expected, getGoal = async () => ({ goal: null })] of [
  [{ state: "paused" }, { status: "paused" }, "objective is required when creating a goal", "当前对话没有目标，请先设置目标"],
  [{ budget: 100 }, { tokenBudget: 100 }, "no existing goal", "当前对话没有目标，请先设置目标"],
  [{ state: "complete" }, { status: "complete" }, "update failed", "目标更新失败，读取当前目标也失败了，请刷新对话后重试",
    async () => { throw Error("private read failure"); }],
  [{ state: "active" }, { status: "active" }, "request timed out", "目标保存超时，请刷新目标状态后再决定是否重试"],
  [{ objective: "Read notes" }, { objective: "Read notes" }, "internal failure\n    at private.js:10", "目标保存失败，请刷新目标状态后重试"],
]) {
  test("web and MCP goal_set return the same safe error for " + JSON.stringify(input), async () => {
    const route = createConversationRoutes({ projectRoot: process.cwd(),
      conversations: {
        getGoal,
        setGoal: async () => { throw Error(reason); },
      },
      media: { resolveMany: () => [] },
    });
    const web = await call(route, "/api/session/goal", { threadId: "t", ...patch });
    assert.equal(web.status, 409);
    assert.deepEqual(JSON.parse(web.body), { error: expected });

    let goalSet;
    registerConversationTools({
      deps: { conversationRoutes: route }, id: z.string(), threadFields: [],
      thread: (_, threadId) => ({ threadId }),
      register(name, description, schema, handler) {
        if (name === "goal_set") goalSet = handler;
      },
    });
    await assert.rejects(goalSet({ thread: "t", ...input }, { conversations: [{ threadId: "t" }] }, undefined,
      { checkGrant: async () => {}, actor: "test", callId: "test-call" }),
      { publicWorkError: true, statusCode: web.status, message: expected });
  });
}
