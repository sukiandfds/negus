# 代码风险盘点（2026-12-17）

范围：Negus 仓库全部自有代码，含 `windows/server`、`ui-feishu`、`scripts`、`macos`、`services/account`、`negus-plugins`、`employees`、`docs`。只读审查，不改代码，不运行测试。

方法：对全部代码文件做模式扫描（密钥、eval、子进程、路径拼接、鉴权、CORS、限流、HTML 注入、静默捕获、定时器、JSON 解析、删除路由等），并精读鉴权、静态文件、请求入口、配置与运维脚本等高危模块；未逐行人读全部 6 万余行第三方/打包产物。

代码规模（不含依赖、dist、runtime）：

| 区域 | 文件数 | 行数 |
| --- | --- | --- |
| windows/server | 256 | 30910 |
| ui-feishu/src + shared | 219 | 18160 |
| scripts | 18 | 2129 |
| macos/scripts | 21 | 5074 |
| negus-plugins | 5 | 579 |
| services/account/worker.mjs | 1 | 36 |

## 风险清单

| 编号 | 等级 | 风险 | 证据 | 建议 |
| --- | --- | --- | --- | --- |
| R1 | 高 | 工作区存在 45 个已修改文件（+450/-178，76 项状态），混有对话、群聊、任务、状态面板、文档和未跟踪验收目录 | `git status`、`git diff --stat` | 发布前确认归属与验收结论，按单拆分提交；未跟踪的 `work/` 目录不入库 |
| R2 | 中高 | 服务默认监听 `0.0.0.0`，仅靠单一 token 鉴权；token 可经 URL 查询参数传递并写入 30 天 HttpOnly Cookie，无请求限速 | `windows/server/main.mjs` 监听段、`http/access-control.mjs` | 局域网暴露时确认是否必须；限定来源或加限速；评估查询串传 token 的泄露面 |
| R3 | 中 | 单文件过大、职责集中：`dot/ongoing.mjs` 629 行、`tasks/task-kernel.mjs` 542 行、`tasks/employee-task-extension.mjs` 521 行、`conversations/state/conversationStore.ts` 461 行、`ConversationView.tsx` 447 行、`main.mjs` 471 行直接接线约 40 个模块 | `wc -l` 与 `main.mjs` import 列表 | 改动前先确认边界，按职责拆分；500 行仅作预警，不为压行数硬拆 |
| R4 | 中 | 仓库携带已决定退出的 Codex Dream Skin 代码（`macos/` 54 个文件）与杂物：根目录 `D:\project`、`xcrun_db`、`windows/tests/xcrun_db`、两个空的 `negus-native-check-*`、`.DS_Store` | `README.md` 第 33 行、`ls` | 清理前核对共用脚本与 CI 依赖，单独批次处理 |
| R5 | 低中 | 主进程没有 `uncaughtException` / `unhandledRejection` 兜底，仅处理 SIGINT/SIGTERM；异常退出时在线请求中断 | 全仓库搜索无结果；`scripts/negus-watchdog.mjs` + launchd 提供 absent→recover，可自动拉起 | 已被守护机制兜底；若要减少瞬断，在主进程补统一异常记录，再交给守护拉起 |
| R6 | 中 | 29 处空 `catch {}` 静默吞错，分布在后端、前端与脚本；多处 `JSON.parse` 直接解析文件或外部响应 | `rg 'catch\s*\(\)?\s*\{\s*\}'`、`rg 'JSON\\.parse'` | 逐处核对是否需要留日志或返回可定位错误，尤其持久化与恢复路径 |
| R7 | 低 | 对话持久化有四种实现，核对后为分层：jsonl 读原生 rollout、app-server 管会话线程、provider 做多渠道路由、agent-conversation-store 存员工绑定 | `main.mjs:126/216/226/240` 与各文件头注释 | 现未见同一记录分叉；后续改对话链路要沿这四层核对 |
| R8 | 中 | 外部进程调用面较广：swift 钥匙串、PowerShell 凭据、cloudflared、codex app-server、osascript、本机浏览器等，平台强绑定 macOS/Windows | `rg 'spawn|execFile'` 命中 20+ 处 | 对每个入参核对是否来自用户输入；平台分支在目标环境做一次实机冒烟 |
| R9 | 低 | 8 处后台 `setInterval` 已逐一核对，全部调用 `unref()` 并在关闭时 `clearInterval`；关闭失败只打印一条告警 | `ops-latency/ledger.mjs`、`realtime-hub.mjs`、`task-kernel.mjs` 等 | 定时器本身无挂起风险；关闭告警缺少具体失败模块名，可补 |
| R10 | 低 | `DiagramViewer` 以 `dangerouslySetInnerHTML` 注入 SVG，其安全性取决于调用方传入的 `svg` 是否已净化（Mermaid 路径已用 DOMPurify 且 `securityLevel: strict`） | `components/DiagramViewer.tsx`、`components/MermaidBlock.tsx` | 保持单一入口净化；新增调用方时强制过 DOMPurify |
| R11 | 低 | 账号服务源码很小（`services/account/worker.mjs` 36 行 + 迁移 SQL），统计时易被同目录 `node_modules` 与 `.cloudflare/output` 打包产物放大 | 目录清单 | 盘点与发布核对时只看源码与迁移，避免把构建产物算入改动 |

## 扫描中未发现的问题

- 私有密钥、私钥、硬编码 Bearer token：未命中。
- `eval` / `new Function`：未命中。
- 前端 `any`：未命中。
- CORS 放行头：未命中（默认同源）。
- 静态文件路径穿越有 `path.resolve` + 前缀校验；token 比较使用 `timingSafeEqual`；证书与访问记录文件按 `0600` 写入。
- 代码中无 `TODO/FIXME/HACK` 标记。

## 复核确认（同日追加）

- 运行时 MCP 的连接使用服务端租约绑定身份、工具范围和线程，参数不能自选身份（`external-assistant/runtime-mcp.mjs`）；`invoke.mjs` 以进程内调用复用同一批 HTTP 业务处理器，没有另写业务流程。
- 后台恢复有 `scripts/negus-watchdog.mjs` 与 launchd 定时作业：后端 absent 时执行 recover。
- `persistence/json-file.mjs` 使用临时文件 + rename 原子写；读取失败只在 `ENOENT` 使用默认值，其余错误抛出。

## 未覆盖

- 未运行任何测试，未实测运行时行为与线上状态。
- 未逐行阅读 `node_modules`、`ui-feishu/dist`、`runtime` 与 `.cloudflare` 打包产物。
- R1、R2、R6 需要结合实际发布与运行日志继续确认。
