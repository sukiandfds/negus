import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import ts from "../../ui-feishu/node_modules/typescript/lib/typescript.js";
const source = await fs.readFile(new URL("../../ui-feishu/shared/features/goals/model/completedGoal.ts", import.meta.url), "utf8");
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { completedGoalMessageId } = await import("data:text/javascript;base64," + Buffer.from(output).toString("base64"));
const goal = { status: "complete", completionTurnId: "first", completionMessageId: "final" };
const reply = (id, turnId = "first", turnStatus = "completed") =>
  ({ id, turnId, turnStatus, role: "assistant", phase: "final_answer" });

test("the bound reply wins across pages and interleaved turns without timestamps", () => {
  const page = [reply("a"), reply("later", "next"), reply("final"), reply("another")];
  assert.equal(completedGoalMessageId(page, goal), "final");
  assert.equal(completedGoalMessageId(page.slice(0, 2), goal), null);
  assert.equal(completedGoalMessageId([reply("final", "next")], goal), null);
});

test("pending, failed, interrupted and non-final messages do not own completion", () => {
  for (const state of ["inProgress", "failed", "interrupted"]) {
    assert.equal(completedGoalMessageId([reply("final", "first", state)], goal), null);
  }
  for (const patch of [{ role: "user" }, { phase: "commentary" }]) {
    assert.equal(completedGoalMessageId([{ ...reply("final"), ...patch }], goal), null);
  }
  assert.equal(completedGoalMessageId([reply("final")], { ...goal, status: "active" }), null);
});

test("only an identified completion turn may supply a missing reply ID", () => {
  const messages = [reply("a"), reply("final"), reply("late", "another")];
  assert.equal(completedGoalMessageId(messages, { ...goal, completionMessageId: undefined }), "final");
  assert.equal(completedGoalMessageId(messages, { status: "complete", updatedAt: 20 }), null);
});
