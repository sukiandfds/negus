import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { executionParams } from "../server/execution/execution-policy.mjs";
import { localActor } from "../server/external-assistant/access.mjs";
import { prepareAssistantTask } from "../server/tasks/assistant-work.mjs";
import { createNativeTaskRuntime } from "../server/tasks/native-task-runtime.mjs";

test("ordinary assistant task_create writes only within the project", async t => {
  const installationRoot = await mkdtemp(path.resolve(".task-access-"));
  t.after(() => rm(installationRoot, { recursive: true, force: true }));
  const root = path.join(installationRoot, "project");
  const grants = path.join(installationRoot, "runtime/local-mcp");
  await mkdir(root);
  await mkdir(grants, { recursive: true });
  await writeFile(path.join(grants, "grant.json"), JSON.stringify({ id: "test", projects: ["p"] }));
  const task = { id: "task", kind: "assistant", runtime: {}, source: {
    kind: "assistant", action: "task_create", actor: { id: "external:" + localActor },
    credentialId: "test", projectId: "p",
  } };
  let thread, turn;
  await prepareAssistantTask(task, null, {
    projectIdentity: { get: () => ({ root }) },
    conversations: { createSession() {
      thread = executionParams("thread/start", { cwd: installationRoot });
      return { threadId: "thread" };
    } },
  });
  const client = {
    subscribe() {},
    request(method, params) {
      turn = executionParams(method, params);
      return { turn: { id: "turn", status: "completed", items: [] } };
    },
  };
  const turnOptions = { cwd: installationRoot, approvalPolicy: "on-request",
    sandboxPolicy: { type: "workspaceWrite", writableRoots: [installationRoot] } };
  const runtime = createNativeTaskRuntime({
    installationRoot, projectFor: () => root,
    resolve: async () => ({ client, threadId: task.runtime.threadId, input: [], turnOptions }),
  });
  const result = await runtime.execute(task, {
    signal: new AbortController().signal, checkpoint() {}, started() {},
  });
  assert.equal(result.status, "completed");
  assert.deepEqual([thread.sandbox, turn.sandboxPolicy.type], ["workspace-write", "workspaceWrite"]);
  for (const params of [thread, turn]) {
    assert.equal(params.cwd, root);
    assert.equal(params.approvalPolicy, "never");
  }
  assert.deepEqual(turn.sandboxPolicy, {
    type: "workspaceWrite", writableRoots: [root], excludeTmpdirEnvVar: true,
    excludeSlashTmp: true, networkAccess: false,
  });
});
