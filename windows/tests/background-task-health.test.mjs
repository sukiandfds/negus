import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createBackgroundTaskService } from "../server/tasks/background-service.mjs";

const fixture = async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "negus-background-health-"));
  const notices = [];
  const employee = { id: "employee", name: "employee", projectRoot: root, mainThreadId: "parent", model: "model", modelProviderId: "provider" };
  const stateFile = path.join(root, "tasks.json");
  // New dispatch belongs to the task kernel. This service only restores old records.
  await fs.writeFile(stateFile, JSON.stringify({ tasks: [{
    id: "legacy-task", employeeId: employee.id, title: "task", state: "completed",
    instructions: "work", threadId: "task-thread", conversationId: "task-conversation", parentThreadId: "parent",
  }] }));
  const service = await createBackgroundTaskService({
    stateFile,
    registry: { list: () => [employee], require: () => employee },
    modelProviders: {},
    projectIdentity: { getForEmployee: () => ({ projectId: "employee-project" }) },
    runtimeMcp: { config(key, grant) {
      assert.equal(key, "legacy-background:task-thread");
      assert.deepEqual(grant().projects, ["employee-project"]);
      assert.equal(grant().actor, employee.name);
      return { "mcp_servers.negus": { url: "http://127.0.0.1:1/mcp" } };
    } },
    queue: { enqueue: async (notice) => { notices.push(notice); return {}; } },
    execution: { getStatus: () => ({ active: true, turnId: "task-turn" }) },
  });
  t.after(async () => { await service.close(); await fs.rm(root, { recursive: true, force: true }); });
  const reopened = service.runtimeOptions({ id: "task-thread" });
  assert.equal(reopened.reloadToolsWhenIdle, true);
  assert.ok(reopened.resume.config["mcp_servers.negus"]);
  await service.onProtocolMessage({ method: "turn/started", params: { threadId: "task-thread", turn: { id: "task-turn" } } });
  assert.equal(service.list("employee")[0].state, "running");
  return { service, notices };
};

test("a background task is interrupted when its Codex process exits", async (t) => {
  const { service, notices } = await fixture(t);
  await service.onHealthState({ phase: "exited", threadId: "task-thread", error: new Error("gone") });

  const task = service.list("employee")[0];
  assert.equal(task.state, "interrupted");
  assert.equal(task.error, "Codex 进程已退出");
  assert.equal(service.hasPendingWork(), false, "an exited task must not keep the service busy");
  assert.equal(notices.length, 1);
  assert.equal(notices[0].threadId, "parent");
  assert.deepEqual(service.actorFor("parent", notices[0].submissionId), { id: "employee", name: "employee" });
  assert.match(notices.at(-1).text, /状态：interrupted/u);
  await service.onHealthState({ phase: "exited", threadId: "task-thread" });
  assert.equal(notices.length, 1);
});

test("transient health phases leave a background task running", async (t) => {
  const { service } = await fixture(t);
  for (const phase of ["checking", "recovering", "healthy"]) {
    await service.onHealthState({ phase, threadId: "task-thread" });
  }
  assert.equal(service.list("employee")[0].state, "running");
  assert.equal(service.hasPendingWork(), true);
});
