# Negus 功能逻辑与对应代码（2026-12-17）

按用户实际使用的入口逐个说明：入口 → 前端链路 → 后端链路 → 数据与规则。逐文件细节见 `files/`。

## 1. 单聊对话（消息页）

- 入口：导航“消息” → `ui-feishu/shared/features/conversations/components/ConversationList/ConversationView`。
- 列表与恢复：`project-directory/` 的 `useProjectConversations` → `/api/sessions` → `conversations/routes/conversation-list-routes.mjs` → `jsonl-conversation-store`（原生 rollout）+ `provider-conversation-store`；`shared/features/conversations/state/conversationStore.ts`（461 行）维护当前会话缓存与同步。
- 发送：`ConversationComposer.tsx` → `useConversationSession` → `data/conversationApi.ts` → `POST /api/session/message` → `conversations/routes/conversation-message-routes.mjs` → `conversation-service.mjs` → `app-server-conversation-store` → `execution/protocol.mjs` + `execution/app-server-client.mjs`（与本机 Codex app-server 通信）。
- 发送前落盘：`submission-store.mjs` 记录提交编号、状态，`submission-recovery.mjs` 在重开时核对，避免重复发送。
- 排队与插入：`follow-up-queue/`（`queue-conversations.mjs`、service、routes），前端 `useFollowUpQueue`、`/api/session/queue`。
- 停止/中断：`/api/session/interrupt` → `conversation-service` → `execution/submission-recovery.mjs` / protocol `interruptTurn`；运行监控 `native-run-monitor.mjs`。
- 模型与强度：输入框 `useConversationModel` → `/api/session/model`、`/api/session/reasoning-effort`；渠道目录来自 `models/`，默认值在 `runtime/model-defaults.json`；员工/任务的模型覆盖在各自服务。
- 目标（/goal）：`goals/`、`conversations/routes/conversation-interaction-routes.mjs` 的 `GET/POST/DELETE /api/session/goal`；原生事件驱动状态。
- 上下文管理：`context-management/context-management-service.mjs` + `/api/session/context`；压力阈值与压缩记录。
- 复制/分支/转移/归档/重命名：`conversation-copy.mjs`、`conversation-history-routes`、`conversation-commands.mjs`、`provider-transfer.mjs`、`conversation-version-store.mjs`。
- 消息渲染：`rendering/ContentRenderer.tsx`、`RenderedImage.tsx`、`shared/components/CodeBlock`、`DiagramViewer`、`MermaidBlock`（DOMPurify + strict）。
- 历史与详情：`status-panel/`（route、resources、activity）→ 右侧详情；前端 `features/status-panel/StatusPanel.tsx`。

## 2. 群聊

- 入口：导航“消息”→ 群列表/群会话；`features/group-chat/`。
- 前端：`GroupWorkspace.tsx`、`MessageTimeline.tsx`、`GroupComposer.tsx`、`useGroupRoom.ts`、`data/groupApi.ts`。
- 后端：`group-chat/rooms.mjs`（房间目录与注册）、`group-service`、`routes.mjs`、`group-room-store.mjs`、`group-task-service.mjs`、`sharing.mjs`（群内分享）、`group-followup-recovery.mjs`、`group-message-selector.mjs`。
- 发送：`POST /api/group/message`；每个员工发言经 `employees/employee-runtime-service.mjs` 和 `agent-conversation-store` 绑定线程，结果按原群事件回传。
- 模型与成员：`PATCH /api/group/rooms`、`/api/group/agent-settings`；`external-assistant/room-tools.mjs` 提供 MCP 对应操作（`room_*`）。
- 能力边界：群员工看到同一项目 cwd（`main.mjs` 中 `employeeWorkRoots` 按项目）。
- 分享/转发：`/api/group/share`、`/api/group/forward`；对应 MCP `room_share`、`room_forward`。

## 3. 员工、派工与任务

- 入口：导航“工作伙伴” → 员工列表与主对话；`features/employee-capabilities/`、`employee-growth/`、`project-directory/`。
- 员工注册：`employees/employee-registry`、`employees/workspace.mjs`、`employees/events.mjs`；种子员工在 `employees/*/employee.json` + `system-prompt.md`。
- 员工主对话打开：`employee_open` / `/api/employee/open` → `employee-runtime-service.mjs` → `agent-conversation-store.mjs` 建立 `direct` 绑定。
- 派工：MCP `source_task`（`delegate_task` / `create_background_task` / `followup_background_task`）→ `tasks/task-kernel.mjs`、`employee-task-extension.mjs`、`background-service.mjs`、`native-task-runtime.mjs`；Web 侧 `TaskList`/`/api/tasks`。
- 回传：任务终态写入账本与回执；`task-followup.mjs`、`employee-runtime-service` 把结果发回来源对话/群；`source_task` 工具负责查状态。
- 停止/修复：`/api/tasks/action`（stop / reconcile / retry-delivery）、`tasks/task-routes.mjs`、`task-queries.mjs`、`task-commands.mjs`。
- 模型路由：`tasks/model-policy.mjs` 根据任务与渠道选择实际执行模型，记录 selectedModel/Provider/reason。
- 员工成长：`employee-growth/`（提案、审核、规则、日志）；接口 `/api/employee-growth/*`，与 MCP `employee_rule_*` 对应。

## 4. 项目与目录

- 项目列表与切换：`project-directory/`（`project-directory/` server：`routes.mjs`、`employee-project-directory.mjs`、`existing-projects.mjs`），项目身份在 `runtime/project-identities.json`。
- 置顶：`/api/project-directory/pin`（`conversation-pins.json`），前端 `usePinnedConversations`；包含旧 localStorage 迁移（见 03）。
- 需求条目：`project-entries/`（`markdown.mjs`、`scope.mjs`）解析 `docs/project-management/items` 的 Markdown。
- 项目管理页：`project-management/`（`store.mjs` 321 行、`page-drafts.mjs`、`routes.mjs`）→ 设置 → 项目管理；MCP `project_entries`、`project_entry_get`、`project_drafts`、`project_draft_create`。
- 项目进度页：`project-progress/`（`store.mjs` 214 行）→ 设置 → 项目进度。
- 项目状态：`project-status/`（`project-status-service.mjs`、`project-activity-index.mjs`）与 `/api/project-status`；设备与更新页内展示。

## 5. 设置

`ui-feishu/shared/features/settings/SettingsPage.tsx` 共 9 个分类：

1. **Codex 原生功能**：`native-codex/NativeCodexSettings` → `/api/codex/experiments`、`/api/codex/skills`。
2. **外部助手活动**：`external-assistant/ExternalAssistant` → 外部接入审批与活动（`external-assistant/*`）。
3. **账号连接**：`connections/ConnectionsSettings` → `/api/connections/*`（cloudflare 等），后端 `connections/`。
4. **图片生成**：`image-generation/ImageSettings` → `windows/server/image-generation/routes.mjs`、`image-settings.mjs`（`runtime/image-settings.json`）、`configured-image-client.mjs`（配置选择与调用）、`fast-image-client.mjs` / `happyevering-client.mjs`。
5. **模型设置**：`models/components/ChannelManager` → `/api/models` 等；后端 `models/model-provider-service.mjs`、`model-catalog.mjs`、`model-defaults-store.mjs`、`shared-config-database.mjs`。
6. **工作台**：`desktop/WorkspacePanel` → `/api/desktop/workspace`（`desktop/` 服务与布局、tiles）。
7. **项目进度**：`project-progress/ProjectProgressApp`。
8. **项目管理**：`project-management/ProjectManagementApp`。
9. **设备与更新**：`device/SystemPanel` → `DeviceStatus` + `project-status/ProjectStatusControl`；后端 `app-update/`、`http/system-routes.mjs`、`instance_admin` MCP。

## 6. 状态面板与通知

- 对话详情/状态面板：`windows/server/status-panel/route.mjs`（带缓存与版本哈希的 `status-panel` 增量接口）、`resources.mjs`（定时刷新 schedules 等）、`topics.mjs`（话题记录）、`topic-projection.mjs`、`activity.mjs`。前端 `features/status-panel/`，通过 SSE + `panelCache.ts` 同步。
- SSE：`http/realtime-hub.mjs` 提供 `/events` 与心跳；前端 `realtime/` 订阅 `sessions_changed`、`tasks_changed`、`group_message_created` 等事件。

## 7. 桌面与快捷入口

- `features/desktop/`：`EditableDesktop.tsx`（可编辑布局与组件）、`WorkspacePanel.tsx`、`desktopApi`；仿拍入口 `/api/apps/lynn/` 挂载独立仓库 `../lynn-photo-workbench`（`image-generation/lynn-workbench-routes.mjs`）。
- MCP：`desktop-tools.mjs`（workspace_layout_get / workspace_tile_set 等）。

## 8. 附件、媒体与成果

- 上传：`features/attachments/` → `/api/uploads/plan`、`/api/uploads`；后端 `media/media-service.mjs`（本地存储、预览、版本）、`cos-attachments.mjs`（对象存储）。
- 读取：`media/attachment-content-service.mjs`（xlsx/docx 文本提取、PDF/图片），`/api/media/:id`。
- 成果：`artifacts/`（`artifact-service.mjs`、`web-output-service.mjs` HTML 报告），MCP `artifact_list`、`artifact_record`、`web_output_create`。

## 9. 分享与转发

- 单聊消息转发：`conversation-forward/`（`selection.mjs`、`conversation-forward-service` + routes），前端 `ForwardMessageDialog`、`MessageSelectionBar`。
- 会话整体复制/转移：`conversation-copy.mjs`、`provider-transfer.mjs`；分享链接 `web_output_create` / 系统 `share-link`。
- 员工消息分享到群：`agent-sharing/`（`routes.mjs`、`agent-publication-service.mjs`、`publication-store.mjs`），前端 `AgentMessageShareControl`。
- 群内分享/转发：`group-chat/sharing.mjs`。
- MCP：`conversation_forward`、`room_share`、`room_forward`。

## 10. 生图与插件

- 生图：`image-generation/` 设置与调用；对话内 `chat_image` MCP（`generate_image`/`edit_image`）与生图运行记录 `image-generation-run-store.mjs`。
- 插件：`negus-plugins/image-border/`（`plugin.json`、backend、mcp、shared、frontend），后端通过 `windows/server/plugins.mjs` 加载；前端 `ui-feishu/src/plugins.tsx`。

## 11. Dot 个人助理（当前不可用）

- 档案设计：`docs/project-management/items/FEAT-028/item.md`（状态 in_progress，记录 2026-12-14 已上线）。
- 代码在档：后端 `windows/server/dot/`（`briefing.mjs` 37 行起、`ongoing.mjs` 629 行、`routes.mjs`、`tools.mjs`）；前端 `ui-feishu/shared/features/dot/`（6 文件）。
- 现状：没有注册到 `main.mjs` / `request-handler.mjs`，`createDotRoutes`、`registerDotTools` 无生产调用；`AppRail.tsx` 无 Dot 导航，`FeishuApp.tsx` 把 `view=dot` 改写为 `messages`；通用 MCP 中也没有 `dot_briefing` 等工具。
- 结论：该功能前端、后端、MCP 三处入口都断开，用户不可用。

## 12. 用量与延迟

- 用量：`http/feature-usage.mjs`（SQLite 操作账本）、`usage-monitor/fusheng-usage-service.mjs`（余额/价表，凭据在 `runtime/`），前端 `usage-monitor/`。
- 延迟：`ops-latency/`（worker_threads 计算 ledger、timeline、incidents），`main.mjs` 装配；前端 `LatencyOperations`（位于未接线的 dot 目录内，当前不可见）。

## 13. 外部助手 MCP 接入

- 接入管理：`external-assistant/access.mjs`、`owner.mjs`、`approvals.mjs`、`routes.mjs`；前端 `features/external-assistant/`。
- 工具分发：`mcp-http.mjs` → `tools.mjs` → 各 `*-tools.mjs` → `invoke.mjs` → 业务 HTTP 路由。
- 权限：`access.mjs` 的密钥与批准记录、`owner.mjs` 的本人账号绑定；运行时 `runtime-mcp.mjs` 租约。

## 14. 运维与发布链路

- 前端构建：`scripts/negus.mjs rebuild` → Vite 产物到 `ui-feishu/dist`。
- 发布快照：`scripts/negus-releases.mjs`（复制运行时、写 release.json、摘要校验、健康检查）与 `negus-release-policy.mjs`。
- 重启：`scripts/negus-supervisor.mjs`（写重启作业、核对 PID、等待空闲、交接）；`negus-backend.mjs` 负责拉起与恢复。
- 守护：`scripts/negus-watchdog.mjs`（check / recover，launchd 安装脚本 `negus-watchdog-macos.mjs`）。
- 隧道：`scripts/negus-tunnel*.mjs`。
