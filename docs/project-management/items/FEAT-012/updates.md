# FEAT-012 更新记录

### 2026-08-03 14:47 +08:00

- 状态：implemented_uncommitted
- 本次更新：新增独立消息操作栏，接入 Clipboard API 和浏览器回退复制。
- 用户影响：消息下方可一键复制原始内容，不刷新会话、不产生服务端操作。
- 验证：定向 Node 测试 9/9；`pnpm build:ui`；`git diff --check`。
- 证据：`docs/negus-knowledge/features/feature-records/FEAT-012-conversation-copy.md`；Git：`uncommitted`。

## 2026-12-14 20:15 +08:00 · 质量审查（MCP 实测）

- 状态：pending_review
- 本次更新：2026-12-14 MCP 实测 message_copy 返回“收到”，与 message_get 的 text 一致；前端入口为 ui-feishu/shared/features/conversations/components/MessageActions.tsx。旧证据路径 web-ui/... 已失效，已更新。
- 用户影响：复制文本的后端来源可用；浏览器点击复制未在本轮验证。
- 证据：work/quality-review-20261214/report.md
