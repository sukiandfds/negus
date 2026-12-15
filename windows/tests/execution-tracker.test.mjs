import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createExecutionTracker } from "../server/execution/execution-tracker.mjs";

test("publishes only complete bubbles, without final answer deltas", () => {
  const events = [];
  const tracker = createExecutionTracker({ broadcast: (event) => events.push(event) });

  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "item/started",
    params: { threadId: "thread-1", item: { id: "commentary-1", type: "agentMessage", phase: "commentary" } },
  });
  tracker.handleProtocolMessage({
    method: "item/agentMessage/delta",
    params: { threadId: "thread-1", itemId: "commentary-1", delta: "分析中" },
  });
  tracker.handleProtocolMessage({
    method: "item/completed",
    params: { threadId: "thread-1", item: { id: "commentary-1", type: "agentMessage", phase: "commentary", text: "已经完成分析" } },
  });
  tracker.handleProtocolMessage({
    method: "item/started",
    params: { threadId: "thread-1", item: { id: "answer-1", type: "agentMessage", phase: "final_answer" } },
  });
  tracker.handleProtocolMessage({
    method: "item/agentMessage/delta",
    params: { threadId: "thread-1", itemId: "answer-1", delta: "最终回复" },
  });

  assert.equal(events.some((event) => event.type === "assistant_delta" && event.itemId === "commentary-1"), false);
  assert.equal(events.some((event) => event.type === "assistant_message_completed" && event.message.text === "已经完成分析"), true);
  assert.equal(events.some((event) => event.type === "assistant_delta"), false);
  tracker.handleProtocolMessage({ method: "item/completed", params: { threadId: "thread-1", item: {
    id: "answer-1", type: "agentMessage", phase: "final_answer", text: "最终回复" } } });
  assert.equal(events.filter(event => event.type === "assistant_message_completed").length, 2);
  assert.equal(tracker.getStatus("thread-1").streamingText, "");
  assert.equal(tracker.getStatus("thread-1").commentary, "已经完成分析");
  assert.equal(tracker.getStatus("thread-1").activities.length, 0);
});

test("publishes generated files with existing file blocks in the completed realtime message", () => {
  const events = [];
  const registerMedia = (source) => ({
    id: "generated-file",
    name: "report.md",
    path: source,
    mimeType: "text/markdown",
    url: "/api/media/generated-file",
  });
  const tracker = createExecutionTracker({ broadcast: (event) => events.push(event), registerMedia });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "item/completed",
    params: { threadId: "thread-1", item: {
      id: "answer-1",
      type: "agentMessage",
      phase: "final_answer",
      text: "报告已生成。\n::file{path=\"/tmp/report.md\"}",
    } },
  });

  const message = events.find((event) => event.type === "assistant_message_completed")?.message;
  assert.equal(message.text, "报告已生成。");
  assert.deepEqual(message.blocks.map((block) => block.type), ["markdown", "file"]);
  assert.equal(message.blocks[1].source, "/api/media/generated-file");
});

test("publishes Codex user-input requests for the web conversation", () => {
  const events = [];
  const tracker = createExecutionTracker({ broadcast: (event) => events.push(event) });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    id: 19,
    method: "item/tool/requestUserInput",
    params: {
      threadId: "thread-1",
      turnId: "turn-1",
      itemId: "item-1",
      isBlocking: true,
      questions: [{ id: "scope", header: "范围", question: "处理哪些内容？", isOther: true, isSecret: false, options: [] }],
    },
  });

  assert.equal(tracker.getStatus("thread-1").phase, "waitingOnUserInput");
  const requested = events.find((event) => event.type === "user_input_requested");
  assert.equal(requested.request.requestId, 19);
  assert.equal(requested.request.questions[0].id, "scope");
});

test("tracks the active turn id and completed tool activity", () => {
  const tracker = createExecutionTracker({ broadcast: () => {} });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-1" } },
  });
  tracker.handleProtocolMessage({
    method: "item/started",
    params: { threadId: "thread-1", item: { id: "command-1", type: "commandExecution", command: "pnpm build:ui" } },
  });
  tracker.handleProtocolMessage({
    method: "item/completed",
    params: { threadId: "thread-1", item: { id: "command-1", type: "commandExecution", command: "pnpm build:ui" } },
  });

  const status = tracker.getStatus("thread-1");
  assert.equal(status.turnId, "turn-1");
  assert.deepEqual(status.activities.map(({ label, detail, completed }) => ({ label, detail, completed })), [
    { label: "命令已完成", detail: "pnpm build:ui", completed: true },
  ]);
});

test("ignores delayed protocol events from a retired turn", () => {
  const events = [];
  const tracker = createExecutionTracker({ broadcast: (event) => events.push(event) });

  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-1" } },
  });
  tracker.handleProtocolMessage({
    method: "item/completed",
    params: {
      threadId: "thread-1",
      turnId: "turn-1",
      item: { id: "commentary-1", type: "agentMessage", phase: "commentary", text: "old commentary" },
    },
  });

  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-2" } },
  });
  tracker.handleProtocolMessage({
    method: "item/started",
    params: {
      threadId: "thread-1",
      turnId: "turn-2",
      item: { id: "answer-2", type: "agentMessage", phase: "final_answer" },
    },
  });
  tracker.handleProtocolMessage({
    method: "item/agentMessage/delta",
    params: { threadId: "thread-1", turnId: "turn-2", itemId: "answer-2", delta: "new answer" },
  });

  tracker.handleProtocolMessage({
    method: "turn/completed",
    params: { threadId: "thread-1", turn: { id: "turn-1", status: "completed" } },
  });
  tracker.handleProtocolMessage({
    method: "item/completed",
    params: {
      threadId: "thread-1",
      turnId: "turn-1",
      item: { id: "commentary-1", type: "agentMessage", phase: "commentary", text: "late old commentary" },
    },
  });
  tracker.handleProtocolMessage({
    method: "item/agentMessage/delta",
    params: { threadId: "thread-1", turnId: "turn-1", itemId: "answer-1", delta: "late old answer" },
  });

  const status = tracker.getStatus("thread-1");
  assert.equal(status.turnId, "turn-2");
  assert.equal(status.phase, "responding");
  assert.equal(status.active, true);
  assert.equal(status.commentary, "");
  assert.equal(status.streamingText, "");
  assert.equal(events.some(event => event.type === "assistant_message_completed" && event.message.text === "late old commentary"), true);
  assert.equal(events.some((event) => event.type === "assistant_commentary" && event.text === "late old commentary"), false);
  assert.equal(events.some((event) => event.type === "assistant_delta" && event.delta === "late old answer"), false);
});

test("does not let an unscoped idle event reset a newer active turn", () => {
  const tracker = createExecutionTracker({ broadcast: () => {} });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-1" } },
  });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-2" } },
  });

  tracker.handleProtocolMessage({
    method: "thread/status/changed",
    params: { threadId: "thread-1", status: { type: "idle" } },
  });

  const status = tracker.getStatus("thread-1");
  assert.equal(status.turnId, "turn-2");
  assert.equal(status.active, true);
  assert.equal(status.phase, "working");
});

test("does not revive a completed turn from an unscoped active event", () => {
  const tracker = createExecutionTracker({ broadcast: () => {} });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-1" } },
  });
  tracker.handleProtocolMessage({
    method: "turn/completed",
    params: { threadId: "thread-1", turn: { id: "turn-1", status: "completed" } },
  });
  tracker.handleProtocolMessage({
    method: "thread/status/changed",
    params: { threadId: "thread-1", status: { type: "active" } },
  });

  const status = tracker.getStatus("thread-1");
  assert.equal(status.turnId, "turn-1");
  assert.equal(status.phase, "completed");
  assert.equal(status.active, false);
});

test("does not let an unscoped turn completion reset a newer active turn", () => {
  const tracker = createExecutionTracker({ broadcast: () => {} });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-1" } },
  });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-2" } },
  });

  tracker.handleProtocolMessage({
    method: "turn/completed",
    params: { threadId: "thread-1", turn: { status: "completed" } },
  });

  const status = tracker.getStatus("thread-1");
  assert.equal(status.turnId, "turn-2");
  assert.equal(status.active, true);
  assert.equal(status.phase, "working");
});

test("keeps a completed turn terminal when its final item completion arrives late", () => {
  const events = [];
  const tracker = createExecutionTracker({ broadcast: (event) => events.push(event) });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-1" } },
  });
  tracker.handleProtocolMessage({
    method: "turn/completed",
    params: { threadId: "thread-1", turn: { id: "turn-1", status: "completed" } },
  });
  tracker.handleProtocolMessage({
    method: "item/completed",
    params: {
      threadId: "thread-1",
      turnId: "turn-1",
      item: { id: "answer-1", type: "agentMessage", phase: "final_answer", text: "Done" },
    },
  });

  const status = tracker.getStatus("thread-1");
  assert.equal(status.phase, "completed");
  assert.equal(status.active, false);
  assert.equal(status.hasFinalAnswer, true);
  assert.equal(status.threadId, "thread-1");
  assert.equal(events.at(-1).type, "sessions_changed");
  assert.equal(events.at(-1).threadId, "thread-1");
});

test("assigns monotonic per-thread event sequences", () => {
  const events = [];
  const tracker = createExecutionTracker({ broadcast: (event) => events.push(event) });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-1" } },
  });
  tracker.handleProtocolMessage({
    method: "item/started",
    params: { threadId: "thread-1", turnId: "turn-1", item: { id: "answer-1", type: "agentMessage", phase: "final_answer" } },
  });
  tracker.handleProtocolMessage({
    method: "item/agentMessage/delta",
    params: { threadId: "thread-1", turnId: "turn-1", itemId: "answer-1", delta: "Done" },
  });

  const sequenced = events.filter((event) => event.eventEpoch && Number.isSafeInteger(event.eventSeq));
  assert.ok(sequenced.length >= 4);
  assert.equal(new Set(sequenced.map((event) => event.eventEpoch)).size, 1);
  assert.equal(sequenced.every((event, index) => index === 0 || event.eventSeq > sequenced[index - 1].eventSeq), true);
});

test("resets startedAt for a new turn", async () => {
  const tracker = createExecutionTracker({ broadcast: () => {} });
  tracker.markSubmitted("thread-1");
  const firstStartedAt = tracker.getStatus("thread-1").startedAt;
  tracker.handleProtocolMessage({
    method: "turn/completed",
    params: { threadId: "thread-1", turn: { status: "completed" } },
  });
  await new Promise((resolve) => setTimeout(resolve, 5));
  tracker.markSubmitted("thread-1");

  assert.notEqual(tracker.getStatus("thread-1").startedAt, firstStartedAt);
});

test("does not overwrite a confirmed turn when only submit confirmation fails", () => {
  const events = [];
  const tracker = createExecutionTracker({ broadcast: (event) => events.push(event) });

  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-new" } },
  });
  tracker.markFailed("thread-1", new Error("turn/start timed out"));

  const status = tracker.getStatus("thread-1");
  assert.equal(status.turnId, "turn-new");
  assert.equal(status.phase, "working");
  assert.equal(status.active, true);
});

test("keeps an authoritative terminal snapshot for clients that missed the final event", () => {
  const tracker = createExecutionTracker({ broadcast: () => {} });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-1" } },
  });
  tracker.handleProtocolMessage({
    method: "item/started",
    params: { threadId: "thread-1", item: { id: "answer-1", type: "agentMessage", phase: "final_answer" } },
  });
  tracker.handleProtocolMessage({
    method: "item/agentMessage/delta",
    params: { threadId: "thread-1", itemId: "answer-1", delta: "最终回复" },
  });
  tracker.handleProtocolMessage({
    method: "turn/completed",
    params: { threadId: "thread-1", turn: { id: "turn-1", status: "completed", durationMs: 12345 } },
  });

  const snapshot = tracker.getStatus("thread-1");
  assert.equal(snapshot.turnId, "turn-1");
  assert.equal(snapshot.phase, "completed");
  assert.equal(snapshot.active, false);
  assert.equal(snapshot.streamingItemId, "");
  assert.equal(snapshot.streamingText, "");
  assert.equal(snapshot.durationMs, 12345);
  assert.equal(typeof snapshot.updatedAt, "string");
});

test("keeps one meaningful reasoning summary and drops empty analysis rows", () => {
  const tracker = createExecutionTracker({ broadcast: () => {} });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "item/started",
    params: { threadId: "thread-1", item: { id: "reasoning-1", type: "reasoning" } },
  });
  assert.equal(tracker.getStatus("thread-1").activities.length, 0);

  tracker.handleProtocolMessage({
    method: "item/reasoning/summaryTextDelta",
    params: { threadId: "thread-1", itemId: "reasoning-1", delta: "正在检查会话加载逻辑" },
  });
  tracker.handleProtocolMessage({
    method: "item/completed",
    params: { threadId: "thread-1", item: { id: "reasoning-1", type: "reasoning" } },
  });

  const activities = tracker.getStatus("thread-1").activities;
  assert.equal(activities.length, 1);
  assert.deepEqual(
    { label: activities[0].label, detail: activities[0].detail, completed: activities[0].completed },
    { label: "分析完成", detail: "正在检查会话加载逻辑", completed: true },
  );
});

test("shows the inner PowerShell command instead of the launcher path", () => {
  const tracker = createExecutionTracker({ broadcast: () => {} });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "item/completed",
    params: {
      threadId: "thread-1",
      item: {
        id: "command-1",
        type: "commandExecution",
        command: '"C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -Command "pnpm build:ui"',
      },
    },
  });

  assert.equal(tracker.getStatus("thread-1").activities[0].detail, "pnpm build:ui");
});

test("clears a stale active state when the authoritative thread is idle", () => {
  const tracker = createExecutionTracker({ broadcast: () => {} });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-1" } },
  });

  tracker.reconcile("thread-1", { type: "idle" });

  assert.equal(tracker.getStatus("thread-1").active, false);
  assert.equal(tracker.getStatus("thread-1").phase, "idle");
});

test("reports an uncertain state when app-server cannot confirm an active thread", () => {
  const tracker = createExecutionTracker({ broadcast: () => {} });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-1" } },
  });

  tracker.reconcile("thread-1", { type: "notLoaded" });

  const status = tracker.getStatus("thread-1");
  assert.equal(status.active, true);
  assert.equal(status.phase, "unknown");
  assert.equal(status.label, "状态暂时无法确认");
  assert.equal(status.turnId, "turn-1");
});

test("restores explicit approval state from the authoritative thread", () => {
  const tracker = createExecutionTracker({ broadcast: () => {} });
  tracker.markSubmitted("thread-1");

  tracker.reconcile("thread-1", { type: "active", activeFlags: ["waitingOnApproval"] });

  assert.equal(tracker.getStatus("thread-1").phase, "waitingOnApproval");
  assert.equal(tracker.getStatus("thread-1").label, "需要在电脑端确认");
});

test("shows app-server recovery and marks the interrupted turn after recovery", () => {
  const events = [];
  const tracker = createExecutionTracker({ broadcast: (event) => events.push(event) });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-1" } },
  });
  const lastEventAt = tracker.getStatus("thread-1").lastEventAt;

  tracker.handleHealthState({ phase: "checking", threadId: "thread-1" });
  assert.equal(tracker.getStatus("thread-1").label, "暂时没有新输出，正在确认状态");
  assert.equal(tracker.getStatus("thread-1").lastEventAt, lastEventAt);
  assert.equal(typeof tracker.getStatus("thread-1").lastProbeAt, "string");

  tracker.handleHealthState({ phase: "recovering", threadId: "thread-1" });
  assert.equal(tracker.getStatus("thread-1").phase, "recovering");
  assert.equal(tracker.getStatus("thread-1").active, true);

  tracker.handleHealthState({ phase: "recovered", threadId: "thread-1" });
  assert.equal(tracker.getStatus("thread-1").phase, "interrupted");
  assert.equal(tracker.getStatus("thread-1").active, false);
  assert.equal(events.some((event) => event.type === "sessions_changed"), true);
});

test("reports an app-server recovery failure without leaving the page active", () => {
  const tracker = createExecutionTracker({ broadcast: () => {} });
  tracker.markSubmitted("thread-1");

  tracker.handleHealthState({ phase: "failed", threadId: "thread-1", error: new Error("restart failed") });

  assert.equal(tracker.getStatus("thread-1").phase, "systemError");
  assert.equal(tracker.getStatus("thread-1").label, "Codex 自动恢复失败");
  assert.equal(tracker.getStatus("thread-1").active, false);
});

test("keeps the active turn stable until the completed turn arrives", () => {
  const tracker = createExecutionTracker({ broadcast: () => {} });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-1" } },
  });
  tracker.handleProtocolMessage({
    method: "item/completed",
    params: {
      threadId: "thread-1",
      item: { id: "answer-1", type: "agentMessage", phase: "final_answer", text: "Done" },
    },
  });

  assert.equal(tracker.getStatus("thread-1").phase, "working");
  assert.equal(tracker.getStatus("thread-1").active, true);

  tracker.handleHealthState({
    phase: "authoritative",
    threadId: "thread-1",
    status: { type: "idle" },
    finalAnswerCompleted: true,
  });
  assert.equal(tracker.getStatus("thread-1").phase, "completed");
  assert.equal(tracker.getStatus("thread-1").active, false);
});

test("restores an unfinished persisted run as interrupted", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "execution-tracker-"));
  const stateFile = path.join(directory, "runs.json");
  try {
    const tracker = createExecutionTracker({ broadcast: () => {}, stateFile });
    tracker.markSubmitted("thread-1");
    tracker.handleProtocolMessage({
      method: "turn/started",
      params: { threadId: "thread-1", turn: { id: "turn-1" } },
    });
    await tracker.close();

    const restored = createExecutionTracker({ broadcast: () => {}, stateFile });
    assert.equal(restored.getStatus("thread-1").phase, "interrupted");
    assert.equal(restored.getStatus("thread-1").active, false);
    assert.equal(restored.getStatus("thread-1").turnId, "turn-1");
    await restored.close();
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("normalizes a persisted recovery failure after the service restarts", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "execution-tracker-recovery-"));
  const stateFile = path.join(directory, "runs.json");
  try {
    await fs.writeFile(stateFile, `${JSON.stringify({
      version: 1,
      statuses: [{
        type: "execution_status",
        threadId: "thread-recovery-failed",
        turnId: "turn-1",
        phase: "systemError",
        label: "Codex 自动恢复失败",
        detail: "app-server exited",
        streamingItemId: "answer-1",
        streamingText: "partial reply",
        active: false,
        updatedAt: "2026-08-03T06:48:27.000Z",
      }],
    }, null, 2)}\n`, "utf8");

    const tracker = createExecutionTracker({ broadcast: () => {}, stateFile });
    const status = tracker.getStatus("thread-recovery-failed");
    assert.equal(status.phase, "interrupted");
    assert.equal(status.label, "项目服务已重启，上一任务已中断");
    assert.equal(status.interruptionReason, "serviceRestart");
    assert.ok(status.notices.includes("项目服务已重启，上一任务已中断"));
    assert.equal(status.updatedAt, "2026-08-03T06:48:27.000Z");
    assert.equal(status.active, false);
    assert.equal(status.streamingItemId, "");
    assert.equal(status.streamingText, "");
    await tracker.close();
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('protocol errors and warnings remain visible through completion and preserve retry state', () => {
  const tracker = createExecutionTracker({ broadcast: () => {} });
  tracker.handleProtocolMessage({ method: 'turn/started', params: { threadId: 't', turn: { id: 'turn' } } });
  tracker.handleProtocolMessage({ method: 'error', params: { threadId: 't', turnId: 'turn', willRetry: true, error: { message: 'retrying' } } });
  assert.equal(tracker.getStatus('t').active, true);
  tracker.handleProtocolMessage({ method: 'error', params: { threadId: 't', turnId: 'turn', willRetry: false, error: { message: '403: 额度不足' } } });
  assert.equal(tracker.getStatus('t').phase, 'failed');
  tracker.handleProtocolMessage({ method: 'turn/completed', params: { threadId: 't', turn: { id: 'turn', status: 'failed' } } });
  assert.deepEqual(tracker.getStatus('t').notices, ['retrying', '403: 额度不足']);
  tracker.handleProtocolMessage({ method: 'warning', params: { threadId: 'idle', message: 'model changed' } });
  assert.equal(tracker.getStatus('idle').active, false);
  assert.deepEqual(tracker.getStatus('idle').notices, ['model changed']);
});

test('native reconnect notices and final failure propagate in order', () => {
  const published = [];
  const tracker = createExecutionTracker({ broadcast: event => published.push(event) });
  tracker.handleProtocolMessage({ method: 'turn/started', params: { threadId: 't', turn: { id: 'turn' } } });
  for (const message of ['Reconnecting... 1/2', 'Reconnecting... 2/2']) {
    tracker.handleProtocolMessage({ method: 'error', params: { threadId: 't', turnId: 'turn', willRetry: true, error: { message } } });
    assert.equal(tracker.getStatus('t').active, true);
    assert.ok(tracker.getStatus('t').notices.includes(message));
  }
  tracker.handleProtocolMessage({ method: 'error', params: { threadId: 't', turnId: 'turn', willRetry: false, error: { message: 'stream disconnected' } } });
  tracker.handleProtocolMessage({ method: 'turn/completed', params: { threadId: 't', turn: { id: 'turn', status: 'failed', error: { message: 'stream disconnected' } } } });
  const status = tracker.getStatus('t');
  assert.equal(status.active, false);
  assert.equal(status.phase, 'failed');
  assert.deepEqual(status.notices, ['Reconnecting... 1/2', 'Reconnecting... 2/2', 'stream disconnected']);
  assert.ok(published.some(event => event.type === 'execution_status' && event.notices?.includes('Reconnecting... 2/2')));
});

test('native user receipt identifies the exact submitted message before assistant progress', () => {
  const events = [];
  const tracker = createExecutionTracker({ broadcast: event => events.push(event) });
  tracker.handleProtocolMessage({ method: 'turn/started', params: { threadId: 't', turn: { id: 'turn' } } });
  tracker.handleProtocolMessage({ method: 'item/started', params: { threadId: 't', turnId: 'turn', item: { type: 'userMessage', id: 'native-id', clientId: 'submitted-id' } } });
  const receipt = events.find(event => event.type === 'user_message_accepted');
  assert.equal(receipt.submissionId, 'submitted-id');
  assert.equal(receipt.turnId, 'turn');
  assert.equal(receipt.threadId, 't');
});

test("marks a running turn interrupted when the app-server process exits", () => {
  const events = [];
  const tracker = createExecutionTracker({ broadcast: (event) => events.push(event) });
  tracker.markSubmitted("thread-1");
  tracker.handleProtocolMessage({
    method: "turn/started",
    params: { threadId: "thread-1", turn: { id: "turn-1" } },
  });

  tracker.handleHealthState({ phase: "exited", threadId: "thread-1", error: new Error("gone") });
  tracker.handleHealthState({ phase: "exited", threadId: "thread-idle", error: new Error("gone") });

  assert.equal(tracker.getStatus("thread-1").phase, "interrupted");
  assert.equal(tracker.getStatus("thread-1").active, false);
  assert.equal(tracker.getStatus("thread-idle").phase, "idle", "idle threads are not touched");
});
