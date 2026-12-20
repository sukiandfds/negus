# FEAT-021 更新记录

### 2026-11-11 纳入需求表

- 状态：implemented_pending_review
- 本次更新：把已有项目记忆入口纳入项目管理条目，同时保留“完整历史不会隐式进入模型上下文”的现有边界。
- 用户影响：需求表能明确项目记忆入口与群聊共享上下文不是同一项能力。
- 证据：`docs/negus-knowledge/features/feature-records/FEAT-021-project-memory-entry.md`。

## 2026-12-14 20:15 +08:00 · 质量审查（MCP 实测）

- 状态：implemented_pending_review
- 本次更新：2026-12-14 MCP 实测 project_memory_get 返回项目定义、计划、更新（30）、决策（0）、rooms 与 managerRef；与网页共用项目记忆 store。提示词与可变上下文入口在 windows/server/conversations/conversation-prompt.mjs。
- 用户影响：项目记忆读取可用且同源；浏览器点击与公网群聊历史未复测。
- 证据：work/quality-review-20261214/report.md

### 2026-12-19 · 技能目录与输入框面板显示分开

- 用户原话：“我希望有的技能，我看不到但是和助手说就会自己用。”确认采用“助手仍可用、面板按需显示”。
- 本次更新：普通对话、员工和群聊继续共用 Codex 技能发现及系统注入目录；Negus 只按环境保存输入框技能面板显示偏好，不关闭助手可用状态，不改技能路径和文件。
- 证据：`docs/project-management/items/FEAT-001/item.md#f001-技能面板`、`windows/server/execution/codex-skill-preferences.mjs`、`windows/tests/native-codex-skills.test.mjs`。2026-12-19 已提交（d8753b7）并上线，release 1797650851650-28f19dc6，前端 feishu-mxtuwjjp；线上 MCP 读回 31 个技能全部可用、5 个在面板显示。
