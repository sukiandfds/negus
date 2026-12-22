import assert from "node:assert/strict";
import test from "node:test";
import { buildDiscussionPrompt } from "../server/group-chat/discussion-prompt.mjs";
import { mentionedAgentIds } from "../server/group-chat/mentions.mjs";

const agents = [
  { id: "manager", name: "Manager Agent", aliases: ["Manager"], responsibility: "coordination" },
  { id: "reviewer", name: "Reviewer Agent", aliases: ["Reviewer"], responsibility: "risk review" },
];

test("finds every mentioned Agent in message order", () => {
  assert.deepEqual(
    mentionedAgentIds("Ask @Reviewer Agent, then @Manager Agent", agents),
    ["reviewer", "manager"],
  );
  assert.deepEqual(mentionedAgentIds("@Reviewer Agent then @Reviewer Agent", agents), ["reviewer"]);
});

test("ordinary room chat mentions nobody", () => {
  assert.deepEqual(mentionedAgentIds("周末要不要先缓一天", agents), []);
});

test("matches aliases and ignores incomplete or longer names", () => {
  assert.deepEqual(mentionedAgentIds("Ask @Reviewer, then @Manager Agent", agents), ["reviewer", "manager"]);
  assert.deepEqual(mentionedAgentIds("@ReviewerAgent should not match", agents), []);
  assert.deepEqual(mentionedAgentIds("@Manager Agent", [{ ...agents[0], name: "Manager", aliases: [] }, agents[1]]), ["manager"]);
});

test("discussion prompt contains only the new public room context", () => {
  const prompt = buildDiscussionPrompt({
    agent: agents[1],
    agents,
    messages: [{ type: "human", authorName: "Hans", text: "Check the current plan" }],
  });

  assert.match(prompt, /Check the current plan/u);
  assert.match(prompt, /\[成员 Hans\] Check the current plan/u);
  assert.match(prompt, /消息标记：成员是真人/u);
  assert.match(prompt, /@Manager Agent/u);
  assert.doesNotMatch(prompt, /@Reviewer Agent/u);
  assert.match(prompt, /只能以自己的身份回复/u);
  assert.match(prompt, /不得代替其他员工发言/u);
  assert.match(prompt, /系统会在你回复后调用被提及的员工/u);
  assert.match(prompt, /按发生顺序/u);
  assert.doesNotMatch(prompt, /Your public role|hidden thinking|private reasoning/u);
});

test("discussion prompt singles out the assignment and an outside quote", () => {
  const prompt = buildDiscussionPrompt({
    agent: agents[1],
    agents,
    messages: [
      { id: "m1", type: "human", authorName: "Hans", text: "earlier note" },
      { id: "m2", type: "human", authorName: "Hans", text: "@Reviewer Agent please review" },
    ],
    assignment: { id: "m2", type: "human", authorName: "Hans", text: "@Reviewer Agent please review" },
    quotedMessage: { id: "q1", type: "human", authorName: "Hans", text: "the original spec" },
    omittedMessageCount: 4,
  });

  assert.match(prompt, /你要回复的是上面最后一次点到你的那条消息/u);
  assert.match(prompt, /the original spec/u);
  assert.match(prompt, /earlier note/u);
  assert.match(prompt, /较早的 4 条/u);
  assert.ok(prompt.indexOf("earlier note") < prompt.indexOf("@Reviewer Agent please review"));
  assert.equal(prompt.split("@Reviewer Agent please review").length - 1, 1);
});

test("does not ask an employee to hand off people the user already named", () => {
  const prompt = buildDiscussionPrompt({
    agent: agents[1],
    agents,
    messages: [
      { id: "m1", sequence: 1, type: "agent", agentId: "manager", authorName: "Manager Agent", text: "上一版不够热烈" },
      { id: "m2", sequence: 2, type: "human", authorName: "Hans", text: "再热烈一点", targetAgentIds: ["reviewer", "manager"] },
    ],
    assignment: { id: "m2", sequence: 2, type: "human", authorName: "Hans", text: "再热烈一点", targetAgentIds: ["reviewer", "manager"] },
  });
  assert.match(prompt, /这条消息已经点了@Manager Agent/u);
  assert.match(prompt, /不要为了交接再点一次/u);
  assert.match(prompt, /紧挨着的上一条/u);
  assert.ok(prompt.indexOf("上一版不够热烈") < prompt.indexOf("再热烈一点"));
});

test("marks a gap instead of treating separated messages as adjacent", () => {
  const prompt = buildDiscussionPrompt({
    agent: agents[1],
    agents,
    messages: [
      { id: "m1", sequence: 4, type: "human", authorName: "Hans", text: "先看登录" },
      { id: "m2", sequence: 12, type: "human", authorName: "Hans", text: "@Reviewer Agent 现在看这个" },
    ],
    assignment: { id: "m2", sequence: 12, type: "human", authorName: "Hans", text: "@Reviewer Agent 现在看这个" },
  });
  assert.match(prompt, /中间省略了 7 条/u);
  assert.doesNotMatch(prompt, /紧挨着的上一条/u);
  assert.ok(prompt.indexOf("先看登录") < prompt.indexOf("中间省略了 7 条"));
  assert.ok(prompt.indexOf("中间省略了 7 条") < prompt.indexOf("现在看这个"));
});

test("keeps a later aside from replacing the assigned request", () => {
  const prompt = buildDiscussionPrompt({
    agent: agents[1],
    agents,
    messages: [
      { id: "m1", sequence: 1, type: "human", authorName: "Hans", text: "@Reviewer Agent 先看登录", targetAgentIds: ["reviewer"] },
      { id: "m2", sequence: 2, type: "human", authorName: "Hans", text: "对了，按钮用蓝色" },
    ],
    assignment: { id: "m1", sequence: 1, type: "human", authorName: "Hans", text: "@Reviewer Agent 先看登录", targetAgentIds: ["reviewer"] },
    heldBackCount: 1,
    omittedBeforeCount: 0,
  });
  assert.match(prompt, /这次要完成的是下面这条/u);
  assert.match(prompt, /还有 1 条点到你的新消息/u);
  assert.match(prompt, /对了，按钮用蓝色/u);
  assert.doesNotMatch(prompt, /较早的/u);
  assert.doesNotMatch(prompt, /紧挨着的上一条/u);
});

test("clips one very long message instead of copying it whole", () => {
  const longText = "规格".repeat(4000);
  const prompt = buildDiscussionPrompt({
    agent: agents[1],
    agents,
    messages: [{ id: "m1", sequence: 1, type: "human", authorName: "Hans", text: longText }],
    assignment: { id: "m1", sequence: 1, type: "human", authorName: "Hans", text: longText },
  });
  assert.match(prompt, /后文省略，公共记录里有全文/u);
  assert.equal(prompt.includes(longText), false);
});

