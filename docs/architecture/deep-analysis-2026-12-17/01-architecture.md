# Negus 技术架构详细分析（2026-12-17）

范围：`windows/server`、`ui-feishu`、`scripts`、`negus-plugins`、`services/account`、`macos`、`employees`、`windows/tests`。本报告基于源码静态核对；逐文件记录见 `files/`，逐目录总结见 `folders/`。

## 1. 总览

Negus 是一个本机常驻的 Node 服务加单页 React 前端：

```
浏览器 (ui-feishu)
   │  HTTP /api/*、/events(SSE)、静态文件
   ▼
windows/server/main.mjs  ── 组合根：创建全部业务服务、路由、定时器、MCP 监听
   ├─ http/request-handler.mjs ── 鉴权 → 维护门禁 → 路由分发 → 静态文件
   ├─ 33 个业务模块 ── 每个模块创建自己的 store/service/routes
   ├─ external-assistant/runtime-mcp.mjs ── 助手运行时租约 MCP（127.0.0.1 动态端口）
   ├─ external-assistant/local.mjs ── 本机 stdio MCP
   └─ external-assistant/mcp-http.mjs ── 外部助手 HTTP MCP（/mcp/muse）
   │
   ▼
runtime/ ── JSON / JSONL / SQLite 持久化；releases/ 发布快照
```

入口文件 `windows/server/main.mjs`（471 行）按顺序完成：

1. 解析参数与环境（端口、token、projectRoot、设备名）。
2. 构造存储：`jsonl-conversation-store`（读原生 rollout）、`app-server-conversation-store`（会话线程）、`provider-conversation-store`（多渠道）、`submission-store`。
3. 构造业务服务：对话、媒体、执行追踪、群聊、员工、任务、项目、模型、状态面板、用量、图片生成等。
4. 构造 `external-assistant` 依赖并暴露 `listenRuntimeMcp`。
5. 创建 `http.createServer(requestHandler)`，默认监听 `NEGUS_BIND_HOST || "0.0.0.0"`。
6. 启动 `followUpQueue`、`museMessages.recover()`、群房间注册等。
7. 注册 SIGINT/SIGTERM，统一关闭所有 store 与连接。

## 2. 请求链路

`windows/server/http/request-handler.mjs`：

- `/mcp/muse` 走外部助手 HTTP MCP 专用分支（先过维护门禁，再用 `external.mcp` 鉴权）。
- 其它路径：
  1. `protectedRoute = pathname.startsWith('/api/') || pathname === '/events'`。
  2. `authorized(request, token)`：支持 URL `?token=` 与 Cookie `codex_demo_token`，使用 `timingSafeEqual` 比较；通过后可选写 30 天 HttpOnly Cookie（`http/access-control.mjs`）。
  3. `maintenance(request,response,url)`：维护锁期间只放行本机或维护密钥请求（`http/maintenance-gate.mjs`）。
  4. `usage.observe` 记录业务操作到 `runtime/usage/features.sqlite`（`http/feature-usage.mjs`）。
  5. 依次调用路由数组，命中即返回；`/api/*` 未命中返回 404。
  6. 非 `/api` 路径交给 `http/static-files.mjs`：先处理 6 条旧链接重定向，再做 `path.resolve` 前缀防穿越，返回静态文件。

`http/` 其它文件：`realtime-hub.mjs`（SSE 推送与心跳）、`request-utils.mjs`（JSON 读取与响应）、`request-fingerprint.mjs`、`system-routes.mjs`（状态、分享链接、版本等系统接口）、`feature-usage.mjs`（路由到 MCP 工具名的操作账本）。

## 3. MCP 体系

- `external-assistant/mcp-http.mjs`：MCP 协议 HTTP 分发；`mcp-tool-groups.mjs`、`mcp-groups/` 定义工具分组；`tools.mjs` 汇总注册。
- `external-assistant/invoke.mjs`：**关键设计**——MCP 工具不另写业务逻辑，而是在进程内构造伪 request 调用同一批 HTTP 路由处理器。`tool definitions own all paths, methods and field mappings`。这保证网页与助手的校验、权限和持久化一致。
- `external-assistant/runtime-mcp.mjs`：`listenRuntimeMcp` 给每个运行时会话发租约 token，身份、工具范围、线程绑定都在服务端解析，工具参数无法自选身份。
- 各工具域：`conversation-tools`、`message`（`messages.mjs`）、`task-commands`/`task-queries`、`room-tools`、`room-transfer`、`handoff-tools`、`model-tools`、`desktop-tools`、`workspace-tools`、`project-tools`、`file-tools`、`output-tools`、`system-tools`、`approval-tools`、`public-source`。
- 外部接入凭据存 `runtime/external-assistant-access.json`，`access.mjs` 提供签发、撤销、识别（sha256 + timingSafeEqual）。

## 4. 持久化与并发模型

- `persistence/json-file.mjs`：`readJsonFile`（仅 ENOENT 用默认值）、`writeTextFileAtomic`（临时文件 + rename）、`createJsonWriter`（串行写链）、`createStateWriter`（写成功后才提交内存态）。
- 对话存储分层：
  - `jsonl-conversation-store.mjs`：读取 Codex 原生 rollout `.jsonl(.zst)`，构建列表与历史，带文件监听与 60s 兜底盘点。
  - `app-server-conversation-store.mjs`：驱动 `app-server` 线程（创建、恢复、steer、中断），依赖 `execution/protocol.mjs` 与 `app-server-client.mjs`。
  - `provider-conversation-store.mjs`：多渠道路由，线程到 provider 的迁移与历史适配。
  - `employees/agent-conversation-store.mjs`：员工对话绑定（direct / group / legacy / room）。
- 事件与状态：`http/realtime-hub.mjs` SSE；各 store 通过事件回调向 `realtime.broadcast` 发事件；前端 `data/*Api.ts` + hooks 消费。
- 并发：`submission-store` 与 `follow-up-queue` 维护消息提交与排队；`tasks/task-kernel.mjs` 用后台循环恢复任务；`conversations/native-run-monitor.mjs` 轮询活动运行；定时器普遍 `unref()`，关闭时清理。

## 5. 前端结构

`ui-feishu/src/main.tsx → FeishuApp.tsx`（411 行）：读 URL 路由（`view`、`roomId`、`agent`、`thread`、`settings` 等），确定 `section`（messages / employees / tasks / settings / dot / plugin:*），组合 `AppRail` 与主视图。

- `AppRail.tsx`：功能导航。当前含 消息、工作伙伴、任务、设置；另有 8 个禁用占位项和“通讯录”（与“工作伙伴”同指向 `employees`）。
- `shared/features/` 按业务域划分（28 个目录）：
  - conversations（66 文件）：列表、正文、输入框、队列、模型选择、历史、复制/分支/转发、状态提示。
  - group-chat（16）：群列表、群消息、创建群、成员与模型设置、分享。
  - project-directory（16）：会话列表、置顶、项目目录、工作区类型。
  - models（16）：渠道目录、默认值、模型选择、基准评分。
  - desktop（14）：可编辑桌面与组件、快捷方式。
  - goals、employee-capabilities、employee-growth、execution、image-generation、settings、device、status-panel、usage-monitor、agent-sharing、conversation-sharing、context-management、attachments、connections、dot 等。
- `shared/shared/` 是公共层：`api`（fetch 封装与 conversationScope）、`hooks`、`model`、`state`（storage、缓存）、`format`、`id`、`presentation`。
- `shared/components/`：通用组件（Avatar、CodeBlock、DiagramViewer、MermaidBlock、DropdownMenu、JumpToLatest、SecretField 等）。
- 每模块分层约定：`components/` + `hooks/` + `model/` + `data/` + `state/`。

## 6. 后端模块职责表

| 模块 | 核心文件 | 职责 |
| --- | --- | --- |
| conversations | conversation-service、submission-store、app-server/provider/jsonl store、routes/ | 会话收发、历史、复制、分支、归档、模型、目标、上下文 |
| external-assistant | invoke、runtime-mcp、mcp-http、*-tools | 通用 MCP 与外部助手 |
| tasks | task-kernel、employee-task-extension、background-service、task-routes | 任务登记、派工、回执、恢复、停止 |
| group-chat | group-service、rooms、routes、sharing、group-followup-recovery | 群聊、群成员、分享转发 |
| employees | employee-registry、employee-runtime-service、agent-conversation-store、events | 员工目录、主对话、运行服务、成长 |
| models | model-provider-service、model-catalog、model-defaults-store、provider-transfer | 模型渠道、目录、默认值、跨渠道 |
| project-* | project-directory、project-entries、project-management、project-progress、project-status | 项目目录、需求条目、进度、状态 |
| execution | app-server-client、protocol、execution-tracker、execution-policy | 与 Codex app-server 通信与执行状态 |
| media / artifacts | media-service、attachment-content-service、artifact-service | 附件上传预览、成果文件 |
| image-generation | routes、configured-image-client、fast/happyevering client、image-settings | 图片生成配置与调用 |
| status-panel | route、resources、topics、activity | 对话详情侧栏数据 |
| ops-latency | service、ledger、worker、timeline、incidents | 延迟统计（worker_threads） |
| computer-control / connections / desktop | 本机控制、连接测试、桌面偏好 | - |
| dot | briefing、ongoing、routes、tools | **Dot 个人助理代码在档，但未注册进服务，前端也无入口** |

## 7. 运维脚本

`scripts/`：
- `negus.mjs`：统一 CLI（build/rebuild/start/stop/status/diagnose/restart）。
- `negus-service-common.mjs`：配置、token、HTTP、锁、身份检查。
- `negus-backend.mjs`：后端启停、健康、恢复、旧内核回退桥接。
- `negus-supervisor.mjs`：受控重启（重启作业文件、PID 核对、交接）。
- `negus-releases.mjs` / `negus-release-policy.mjs` / `negus-release-request.mjs` / `negus-reviewed-source.mjs`：发布快照、校验、策略与请求。
- `negus-frontend.mjs` / `negus-frontend-retention.mjs`：前端构建与保留策略。
- `negus-tunnel*.mjs`：Cloudflare 隧道。
- `negus-watchdog*.mjs`：健康检查与恢复（launchd）。
- `negus-mcp.mjs`、`negus-model-catalog.mjs`、`negus-deployment.mjs`、`negus-computer-setup.mjs`。

## 8. 测试与验证

`windows/tests/` 121 个 `*.test.mjs` 配合 `fixtures/`；前端 `ui-feishu/validation/` 是浏览器与构建验证脚本。本次未运行测试。

## 9. 架构层已识别的结构问题

1. `main.mjs` 471 行集中组装约 40 个模块，新增依赖需改一处大文件。
2. Dot 模块与主服务脱节（详见 02、03）。
3. 兼容层在前后端多处并存（见 03）。
4. 多个大文件超过 440 行：`dot/ongoing.mjs`(629)、`tasks/task-kernel.mjs`(542)、`tasks/employee-task-extension.mjs`(521)、`conversationStore.ts`(461)、`ConversationView.tsx`(447)、`main.mjs`(471)。
