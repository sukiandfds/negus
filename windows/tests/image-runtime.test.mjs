import test from "node:test";
import assert from "node:assert/strict";
import { conversationPrompt } from "../server/conversations/conversation-prompt.mjs";

test("ordinary and employee instructions share the same image policy", async () => {
  assert.ok((conversationPrompt()).includes("image/SKILL.md"));
  assert.ok(conversationPrompt("employee").includes("image/SKILL.md"));
});
