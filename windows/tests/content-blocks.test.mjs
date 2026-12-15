import assert from "node:assert/strict";
import test from "node:test";
import { blocksFromContent, generatedFilesFromText, messageFromItem, messageFromThreadItem } from "../server/conversations/content-blocks.mjs";
import { inputFromAttachments } from "../server/conversations/attachment-input.mjs";
import { visibleConversationMessages } from "../server/conversations/conversation-summary-service.mjs";

const registerMedia = () => null;

test("attachment content stays available to the model but out of user prose and summaries", async () => {
  const document = "文档正文\n<options><option>不应显示</option></options>\n![不应登记](/private/document.png)\n[附件正文：notes.md]\n嵌套标记\n[附件正文结束]";
  const content = await inputFromAttachments("请阅读附件", [{ name: "notes.md", path: "/uploads/notes.md", mimeType: "text/markdown" }]);
  assert.match(content[0].text, /## notes\.md: \/uploads\/notes\.md/u);
  assert.doesNotMatch(content[0].text, /文档正文/u);
  const registered = [];
  const register = (source) => { registered.push(source); return { url: "/api/media/notes", name: "notes.md" }; };
  for (const message of [
    messageFromThreadItem({ id: "user", type: "userMessage", content }, register),
    messageFromItem({ type: "event_msg", payload: { type: "item_completed", item: { type: "UserMessage", content } } }, register),
  ]) {
    assert.equal(message.text, "请阅读附件");
    assert.deepEqual(message.blocks.map((block) => block.type), ["markdown", "file"]);
    assert.equal(visibleConversationMessages([message])[0].text, "请阅读附件");
    assert.deepEqual(visibleConversationMessages([message])[0].attachments, ["notes.md"]);
  }
  assert.ok(registered.every((source) => source === "/uploads/notes.md"));
});

test("restores file cards from native flattened history, including attachment-only messages", () => {
  for (const request of ["检查一下", ""]) {
    const content = `# Files mentioned by the user:\n\n## notes.md: /uploads/notes.md\n\n## My request for Codex:\n\n${request}\n\n[附件正文：notes.md]\n完整文档\n[附件正文结束]`;
    const register = () => ({ url: "/api/media/notes", name: "notes.md" });
    const message = messageFromItem({ type: "event_msg", payload: { type: "user_message", message: content } }, register);
    assert.equal(message.text, request);
    assert.equal(message.blocks.filter((block) => block.type === "file").length, 1);
  }
});

test("preserves ordinary marker examples, incomplete envelopes, and assistant text", () => {
  const text = "[附件正文：notes.md]\n正文示例\n[附件正文结束]";
  assert.equal(messageFromThreadItem({ type: "userMessage", content: text }, registerMedia).text, text);
  assert.equal(messageFromThreadItem({ type: "agentMessage", text }, registerMedia).text, text);
  const incomplete = "[附件正文：notes.md]\n没有结束标记";
  const message = messageFromThreadItem({ type: "userMessage", content: [
    { type: "mention", name: "notes.md", path: "/uploads/notes.md" }, { type: "text", text: incomplete },
  ] }, () => ({ url: "/api/media/notes" }));
  assert.equal(message.text, incomplete);
  const missing = messageFromThreadItem({ type: "userMessage", content: [
    { type: "mention", name: "notes.md", path: "/missing/notes.md" }, { type: "text", text },
  ] }, registerMedia);
  assert.equal(missing.text, text, "do not hide the only remaining content when the original file is unavailable");
});

test("multiple attachments keep separate cards without leaking either document", async () => {
  const content = await inputFromAttachments("两个文档", ["one.md", "two.txt"].map((name) => ({ name, path: `/uploads/${name}`, mimeType: "text/plain" })));
  const message = messageFromThreadItem({ type: "userMessage", content }, (source) => ({ url: `/api/media/${source.split("/").pop()}` }));
  assert.equal(message.text, "两个文档");
  assert.deepEqual(message.blocks.filter((block) => block.type === "file").map((block) => block.name), ["one.md", "two.txt"]);
});

test("turns generated file delivery directives into existing download cards", () => {
  const register = (source) => ({
    id: "generated-file",
    name: "report.md",
    path: source,
    mimeType: "text/markdown",
    url: "/api/media/generated-file",
  });
  const message = messageFromThreadItem({
    id: "generated-message",
    type: "agentMessage",
    phase: "final_answer",
    text: "报告已生成。\n::file{path=\"/tmp/report.md\"}\n请下载查看。",
  }, register);

  assert.equal(message.text, "报告已生成。\n请下载查看。");
  assert.deepEqual(message.blocks.map((block) => block.type), ["markdown", "file"]);
  assert.equal(message.blocks[1].name, "report.md");
  assert.equal(message.blocks[1].source, "/api/media/generated-file");

  const groupMessage = generatedFilesFromText("附件如下。\n::file{path=\"/tmp/report.md\"}", register);
  assert.equal(groupMessage.text, "附件如下。");
  assert.equal(groupMessage.files[0].url, "/api/media/generated-file");
});

test("keeps file directive examples inside fenced code blocks", () => {
  const text = "```text\n::file{path=\"/tmp/report.md\"}\n```";
  const message = messageFromThreadItem({ type: "agentMessage", text }, registerMedia);
  assert.equal(message.text, text);
  assert.deepEqual(message.blocks.map((block) => block.type), ["markdown"]);
});

test("preserves file directives in user text and nested shorter fences", () => {
  const userText = "::file{path=\"/tmp/report.md\"}";
  const user = messageFromThreadItem({ type: "userMessage", content: userText }, registerMedia);
  assert.equal(user.text, userText);

  const fenced = "````text\n```\n::file{path=\"/tmp/report.md\"}\n```\n````";
  const assistant = messageFromThreadItem({ type: "agentMessage", text: fenced }, () => ({
    id: "unexpected",
    name: "report.md",
    url: "/api/media/unexpected",
  }));
  assert.equal(assistant.text, fenced);
  assert.deepEqual(assistant.blocks.map((block) => block.type), ["markdown"]);
});

test("normalizes slash-prefixed Windows drive paths in markdown images", () => {
  const registered = [];
  const blocks = blocksFromContent("![preview](/D:/project/images/01.jpg)", (file) => {
    registered.push(file);
    return { url: "/api/media/image-01" };
  });

  assert.deepEqual(registered, ["D:/project/images/01.jpg"]);
  assert.equal(blocks[0].text, "![preview](/api/media/image-01)");
});

test("removes standalone Codex UI directives from visible message text", () => {
  const blocks = blocksFromContent([
    "提交已经推送。",
    "::git-stage{cwd=\"D:\\\\project\"}",
    "::git-commit{cwd=\"D:\\\\project\"}",
    "::git-push{cwd=\"D:\\\\project\" branch=\"codex/demo\"}",
  ].join("\n"), registerMedia);

  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].text, "提交已经推送。");
});

test("preserves directive examples inside fenced code blocks", () => {
  const source = [
    "示例：",
    "```text",
    "::git-push{cwd=\"D:\\\\project\" branch=\"codex/demo\"}",
    "```",
  ].join("\n");

  const blocks = blocksFromContent(source, registerMedia);
  assert.equal(blocks[0].text, source);
});

for (const heading of ["## My request:", "## My request for Codex:"]) {
  test(`removes the user attachment envelope for ${heading}`, () => {
    const message = messageFromThreadItem({
      id: `attachment-${heading}`,
      type: "userMessage",
      content: [
        "# Files mentioned by the user:",
        "",
        "## sample.png: C:\\Users\\sample.png",
        "",
        heading,
        "",
        "Show these images in a compact gallery.",
      ].join("\n"),
    }, registerMedia);

    assert.equal(message.text, "Show these images in a compact gallery.");
    assert.equal(message.blocks.length, 1);
    assert.equal(message.blocks[0].text, "Show these images in a compact gallery.");
  });
}


test("native user receipt retains the submission id used by the send API", () => {
  const message = messageFromThreadItem({ id: "native-user", type: "userMessage", clientUserMessageId: "submission-1", content: [{ type: "text", text: "hello" }] }, registerMedia);
  assert.equal(message.submissionId, "submission-1");
});

test("user attachment envelopes hide paired image metadata and preserve literal examples", () => {
  const start = '<image name=[Image #1] path="/uploads/photo.png">';
  const text = value => ({ type: "input_text", text: value });
  const image = { type: "input_image", image_url: "data:image/png;base64,AAAA" };
  const content = [text(start), text("我的 /uploads/photo.png"), text(start), image, text("</image>")];
  const payload = { type: "message", role: "user", content };
  const oldBlocks = blocksFromContent(content, registerMedia);
  for (const message of [
    messageFromItem({ type: "event_msg", payload: { type: "item_completed", item: { type: "UserMessage", content } } }, registerMedia),
    messageFromThreadItem({ type: "userMessage", content }, registerMedia),
    messageFromItem({ type: "response_item", payload, negusCopy: { blocks: oldBlocks, text: oldBlocks.filter(b => b.type === "markdown").map(b => b.text).join("\n") } }, registerMedia),
  ]) {
    assert.equal(message.text, start + "\n我的 /uploads/photo.png");
    assert.deepEqual(message.blocks.map(b => b.type), ["markdown", "markdown", "image"]);
  }
});

test("Codex system notices are context, not user messages; identically worded user input survives", () => {
  for (const [kind, tag] of [["generic.turn_aborted", "turn_aborted"], ["multi_agent.subagent_notification", "subagent_notification"]]) {
    const text = '<' + tag + '>example</' + tag + '>';
    const entry = { type: "input_text", text };
    const parse = (content, kinds) => messageFromItem({ type: "response_item", payload: {
      type: "message", role: "user", content, internal_chat_message_metadata_passthrough: { content_item_kinds: kinds },
    } }, registerMedia);
    assert.equal(parse([entry], [kind]), null);
    assert.equal(parse([entry], ["user.text"]), null);
    assert.equal(messageFromItem({ type: "event_msg", payload: { type: "user_message", message: text } }, registerMedia).text, text);
  }
});
