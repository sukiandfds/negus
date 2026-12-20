import test from "node:test";
import assert from "node:assert/strict";
import { conversationPrompt } from "../server/conversations/conversation-prompt.mjs";
import { readFileSync } from "node:fs";
const manual = readFileSync(new URL("../server/tool-guides/maintenance/SKILL.md", import.meta.url), "utf8");
const operations = readFileSync(new URL("../../docs/operations/NEGUS_SERVICE_CONTROL.md", import.meta.url), "utf8");
test("the shared prefix lists maintenance without preloading its commands", () => {
  const prompt = conversationPrompt("角色职责", "本轮上下文");
  assert.match(prompt, /maintenance\/SKILL.md/);
  assert.match(prompt, /角色职责/);
  assert.match(prompt, /本轮上下文/);
  assert.doesNotMatch(prompt, /gh api user\/repos|scheduled 仅代表已安排/);
  assert.match(prompt, /::file\{path="文件的服务器绝对路径"\}/);
});
test("employee replies use the unconditional prohibited-wording ban and answer the latest question first", () => {
  const prompt = conversationPrompt("角色职责");
  assert.match(prompt, /^第一条：所有助手在任何回复中一律禁用“不能”“尚未确定”“无法证明”等空泛措辞及同义说法。直接说明事实、原因、实际结果和下一步。/u);
  assert.match(prompt, /第一句回答用户最新的问题，先说结论/u);
  assert.match(prompt, /maintenance\/SKILL.md/);
  assert.match(manual, /后台自动发布.*核对整包并登记原任务/u);
  assert.match(operations, /核心、共用及反复问题必须有独立审核任务.*未完成审核时不填通过/u);
  assert.match(operations, /重新取得相应审核后.*recheck <原任务编号>/u);
});
test("maintenance instructions identify host platform and keep unsupported recovery explicit", () => {
  assert.match(manual, /^## macOS：按目的选入口$/m);
  assert.match(manual, /只发布前端 \| `node scripts\/negus\.mjs rebuild`/);
  assert.match(manual, /Windows 先读 `windows\/scripts\/restart-web-demo\.ps1` 和 PROJECT\.md/);
  assert.match(manual, /docs\/operations\/NEGUS_SERVICE_CONTROL\.md/);
  assert.match(operations, /连续失败3次后恢复回退快照的前端文件和后端代码，并再次验证/);
  assert.match(operations, /Windows 系统恢复与发行包尚未适配/);
});
