# 问题清单：代码定位与修改风险（2026-12-17）

来源：前序架构分析、兜底筛查与 MCP 实测验收（138 项 CAP）。每条给出：用户影响 → 代码链路定位 → 修改方向 → 修改风险。未改代码。

## P0 · 阻断

### I-01 Dot 个人助理三端断开（前端 / HTTP / MCP）

- **用户看到：** 导航没有 Dot；旧 `view=dot` 链接被改写到消息页；MCP 调用 Dot 工具不存在。
- **代码定位：**
  - `ui-feishu/src/FeishuApp.tsx:173` `if (next === 'dot') next = 'messages';`、`:130/136/139/159/174/280` 残留 dot 分支。
  - `ui-feishu/src/AppRail.tsx:21-30` `nav` 数组没有 Dot 项。
  - `ui-feishu/shared/features/dot/` 6 个组件（`DotPage.tsx`、`OngoingDot.tsx`、`useDot.ts` 等）没有任何外部 import。
  - `windows/server/dot/routes.mjs:3` `createDotRoutes(dot, ongoing)` 无生产调用；`windows/server/dot/tools.mjs:5` `registerDotTools({deps, register, id})` 无调用。
  - `windows/server/main.mjs` 未 import dot；`windows/server/http/request-handler.mjs` 路由列表无 `createDotRoutes`。
  - `windows/server/http/feature-usage.mjs:61` 仍保留 `dot/ongoing` 映射，说明模型曾接入后被断掉。
- **根因：** 服务组合根缺少 Dot 的实例化与路由/工具注册，前端入口被重定向；FEAT-028 记录的 2026-12-14 发布版本与当前源码/运行版本不一致。
- **修改方向：** 若要恢复：在 `main.mjs` 构造 `dot`（`dot/briefing.mjs` `createDot`）与 `ongoing`（`dot/ongoing.mjs` `createOngoingDot`）→ 注册 `createDotRoutes` 到路由数组 → 通过 `registerDotTools` 注册 4 个 MCP 工具 → `AppRail` 加 Dot 项、`FeishuApp` 恢复 Dot 视图、`Section` 类型加 `dot`。
- **修改风险：**
  - `dot/tools.mjs` 依赖 `deps.dot`、`deps.ongoing` 及权限回调，必须按 `dot-*.test.mjs`（5 个测试）的依赖形状接入。
  - `AppRail` 的 `Section` 来自 `features/project-directory/model/workspaceTypes.ts`，加 `dot` 会影响路由解析与持久化。
  - 不改 `feature-usage` 的 `dot/ongoing` 映射，否则用量记录失真。
  - 若选择删除：必须同步删 `FeishuApp` 的 7 处 dot 分支、`feature-usage` 的映射、`dot-*.test.mjs`，并更新 FEAT-028 记录。

### I-02 回退兼容桥接文件缺失（FEAT-009）

- **用户/运维影响：** 旧版任务服务回退路径和 `release-transition.test.mjs` 依赖的模块不存在，回退与相关测试会失败。
- **代码定位：** `windows/tests/release-transition.test.mjs:70` `await import('../../scripts/negus-legacy-task-bridge.mjs')`；`:76` 复制 `scripts/negus-legacy-task-bridge.mjs`、`ui-feishu/kernel/task-kernel.mjs`、`ui-feishu/kernel/native-task-runtime.mjs`；当前仓库这些路径均不存在；`scripts/negus-backend.mjs` 也无 `legacy-task-bridge` 引用。
- **修改风险：** 恢复文件要和 FEAT-009 的暂停/清锁/回退流程一致；测试还依赖 `runtime/releases` 旧快照，不能用简化桩骗过 `release-transition` 的启动核对。

## P1 · 高

### I-03 `repair_diff` 对普通任务返回误导性错误（2026-12-18 复测已修复）

- **用户/助手看到：** 对项目 51 个任务调用 `project_task.repair_diff` 全部返回「对象编号与当前项目不匹配或不存在」。
- **代码定位：** `windows/server/external-assistant/task-commands.mjs:75-79`：
  `const { task } = resolveTask(p, a.task); if (task.source?.action !== 'repair_task_create') throw denied();`
  `denied()` 来自 `external-assistant/access.mjs:6`，文案固定为“接入已失效或对象不可用”，对外被渲染为“对象编号与当前项目不匹配或不存在”。
- **事实：** 全项目（含员工项目）任务中没有 `source.action === 'repair_task_create'` 的任务，因此该能力无法在不新建修复任务的情况下验收。
- **修改方向：** 非修复任务时给出“该任务不是修复任务，请用 repair_task_create 创建”的 400；保留 `denied()` 只用于无权限。
- **修改风险：** `acceptance-repair.test.mjs`、`acceptance-tasks.test.mjs` 可能断言旧错误文案；如改错误，同步更新。新建修复任务验收会占用模型额度并产生任务记录，需用户允许后执行。
- **2026-12-18 复测：** 运行版本 `1797523806152-c06044f0` 中该逻辑已迁到 `external-assistant/task-queries.mjs:71`，改为对任意项目任务返回 `task/state/proposal/applyRequested/error`，实测通过。

### I-04 `source_task.list_tasks` 在本机 MCP 不可用

- **用户看到：** 本机 MCP 调 `source_task.list_tasks` 返回「list_tasks 只查询当前来源对话的派工；请用 task_list 加项目编号查项目任务」。
- **代码定位：** `windows/server/external-assistant/handoff-tools.mjs:11-12` 明确在无来源对话时抛错；`:37` 定义工具。
- **判断：** 设计上只服务“当前来源对话”的助手运行时；本地 stdio MCP 无来源对话，属能力边界。但产品能力表 CAP-TASK-012 把它列为 MCP 入口，导致验收只能部分通过。
- **修改风险：** 若要支持本机查询，需要新增明确的来源参数或让调用方改用 `project_task.task_list`；改此工具会影响外部助手权限边界（不能把项目里所有任务暴露给无来源调用）。
- **2026-12-18 修复：** 无来源对话的 MCP 调 `source_task.list_tasks` 时，传 `project` 复用 `project_task.task_list` 的任务账本，传 `taskIds` 按编号跨任务账本读取，`delegatesOnly` 返回在册员工；员工和群内来源对话继续只查当前来源范围。版本 `1797524805105-e2a4e7bb` 实调通过，结果与 `project_task.task_list`、`task_get` 一致。

### I-05 生图模型目录读取偶发失败

- **用户看到：** `model_catalog.list_image_models` 前两次报“读取失败，请按调用编号在项目中核查”，后续重试成功；`cfg_image.image_config_probe(discover)` 同步报“模型查询失败，请检查 API 地址和网络”。
- **代码定位：** `windows/server/external-assistant/output-tools.mjs:95-100` → `image-generation/configured-image-client.mjs:12-34,51`（`listModels`）→ `happyevering-client.mjs:180` 向供应商 `/v1/models` 请求；`image-generation/routes.mjs:28` 统一包装为上述错误。
- **修改风险：** 错误文案来自供应商网络层，不能靠吞错解决；如需超时/缓存，注意 settings 切换后必须立刻用新配置（当前注释要求按调用时读取设置），缓存要带 revision。

## P2 · 中

### I-06 左侧导航两个入口同指“工作伙伴”且同时高亮

- **用户看到：** 展开侧栏有“工作伙伴”和“通讯录”，两项都跳到员工页；在员工页两项都高亮。“工作台”在导航里置灰，但设置里有同名可用“工作台”。
- **代码定位：** `ui-feishu/src/AppRail.tsx:23` `{label:'工作伙伴', id:'employees'}`、`:28` `{label:'通讯录', id:'employees'}`；`:33` `className={... id === section ? 'selected' : ''}` 对两项同时生效；`:26` `{label:'工作台'}` 无 `id` 被禁用。
- **修改方向：** 删除“通讯录”或改为不同页面/锚点；把“工作台”导航接到 `settings=workspace` 或改名。
- **修改风险：** `rail-secondary` 只在窄屏样式里隐藏（`ui-feishu/src/style.css:220,239`）；删除会影响手机展开菜单截图验收；`Section` 类型与选择器测试。

### I-07 项目管理与项目进度两页重复解析同一批需求文档

- **用户看到：** 设置→项目管理 与 设置→项目进度 都显示“当前进行中 / 最近更新 / 全部工作”，内容来源相同但由两套逻辑生成。
- **代码定位：** `windows/server/project-management/store.mjs`（321 行）与 `windows/server/project-progress/store.mjs`（214 行）都调用 `project-entries/markdown.mjs` 的 `indexSections/parseTable/readDocument`；路由 `project-management/routes.mjs` 与 `project-progress/routes.mjs` 各自返回。
- **修改风险：** 两页都有 MCP（`project_entries`/`project_progress`）与用量键（`project_entries`/`project_progress`），合并会同时改网页、MCP 与 `request-handler-routing.test.mjs`；`project-management.test.mjs`、`detail-matter-acceptance.mjs` 依赖现有结构。

### I-08 损坏状态文件被静默当作空状态并覆盖

- **用户看到：** 状态文件（如发布记录、上下文阈值）损坏后不会报错，后续写入会把原内容覆盖成空/默认。
- **代码定位：** `windows/server/agent-sharing/publication-store.mjs:13` `catch {}` 读档失败回退 `{}`；`windows/server/context-management/context-management-service.mjs:39` 同型。
- **修改方向：** 读档捕获后先备份原文件并抛出可定位错误，不写回空状态。
- **修改风险：** 该改动会让原本“容错启动”的损坏路径变成启动失败，需确认现有测试没有构造损坏文件期待默认值；`context-management-service.test.mjs` 可能受影响。

### I-09 监听 `0.0.0.0` + URL 查询串传 token + 无限速

- **代码定位：** `windows/server/main.mjs:467` `server.listen(port, process.env.NEGUS_BIND_HOST || "0.0.0.0", ...)`；`windows/server/http/access-control.mjs:27-42` 支持 `?token=` 并写 30 天 HttpOnly Cookie（名称 `codex_demo_token`），无速率限制。
- **修改风险：** 默认改 `127.0.0.1` 会让局域网访问与部分公网入口失效（需同时改隧道/分享链接）；去掉 `?token=` 会让分享链接与首次打开失效；加限速要避免误伤 SSE、长查询与 MCP 调用。

## P3 · 低（兼容层与死代码）

| 问题 | 代码定位 | 修改风险 |
| --- | --- | --- |
| 旧书签重定向 | `windows/server/http/static-files.mjs:15-38`（6 条、含 `employeeId→agent`） | 删后旧书签 404；历史决定要求保留 |
| 旧群聊链接自动开第一个群 | `ui-feishu/src/FeishuApp.tsx:75,123,149-157` | 与上一条成对；只删一层留下空转 |
| 旧用量缓存键 | `usage-monitor/hooks/useUsageMonitor.ts:7,11` | 删除只影响首次加载 |
| 置顶 localStorage 迁移 | `project-directory/data/conversationPins.ts:6-7,13,21-26`；服务端 `project-directory/routes.mjs:16-27` 的 `legacy` 数组 | 删后未迁移的老浏览器置顶不生效 |
| 旧外部接入凭据格式 | `external-assistant/access.mjs:30-41` | 删后旧接入失效 |
| 旧 Windows 浮生凭据路径 | `usage-monitor/fusheng-usage-service.mjs:72-86`；`main.mjs:377` 传入 | 删后旧 Windows 用户需重填 |
| 生图 legacy 模式 / `LYNN_*` 环境别名 | `image-generation/configured-image-client.mjs:13-32`；`happyevering-client.mjs:53-58` | `LYNN_*` 在 FEAT-015 明确保留；`legacy` 模式仅测试在用 |
| 旧发布入口校验 | `scripts/negus-releases.mjs:44-52`（`remote-room-demo.mjs`） | 旧快照仍在 `runtime/releases`，删后旧快照无法校验/回退 |
| 旧外部任务账本合并 | `external-assistant/legacy-task-ledger.mjs`；`external-assistant/task-queries.mjs:41-43` | 删后历史任务消失；合并未按 id 去重 |
| 旧员工单聊绑定分类 | `employees/agent-conversation-store.mjs:111,181-182,240-246` | 数据分类，删了旧单聊打不开 |
| 死代码：`conversationBatch.ts` | `ui-feishu/shared/features/conversations/state/conversationBatch.ts`（50 行），仅 `windows/tests/conversation-batch.test.mjs` 引用 | 删代码须同时删测试 |
| 死代码：`isNearBottom` | `ui-feishu/shared/components/JumpToLatest/useReturnToBottom.ts:12`，无引用 | 无风险 |
| 死代码：`catalogDefaultEffort` | `windows/server/models/model-catalog.mjs:44`，仅 `model-capabilities.test.mjs` 引用 | 删需同步改测试 |
| 已决定退出的 Dream Skin | `macos/`（54 文件）、`macos/scripts/*` | 删除前核对 CI 与共用脚本 |

## 修改时总原则与风险

1. **同源业务层**：网页和 MCP 共享 HTTP 处理器（`external-assistant/invoke.mjs`）。修改某路由会同时改变网页与 MCP 行为，验收必须两边都跑。
2. **schema 与 mcp-groups**：新增/改 MCP 动作要同时改 `windows/server/external-assistant/*-tools.mjs` 与 `mcp-groups/*.json`；只改一处会导致本地 MCP 看不到动作（本次 173 个动作即从 schema 读取）。
3. **不要动 `invoke.mjs` 的 externalActor 语义**：助理署名、权限和审批依赖它；错误改动会让外部助手以用户身份操作。
4. **测试面**：`dot-*.test.mjs`（5）、`release-transition.test.mjs`、`acceptance-repair.test.mjs`、`project-management.test.mjs`、`conversation-batch.test.mjs`、`model-capabilities.test.mjs`、`image-settings.test.mjs` 与本次改动直接相关。
5. **未执行写操作**：本次验收未真实创建会话/任务/修复任务，因此所有写路径的通过仅是 schema + 业务层探测，不是最终行为验收。

## 建议修复顺序

1. I-01 Dot 决策（恢复或删除）与 I-02 回退桥接缺失。
2. I-03 `repair_diff` 文案与验证。
3. I-08 损坏文件处理、I-09 暴露面。
4. I-06 导航重复、I-07 两页重复。
5. 低风险死代码与兼容层（按 `03-fallback-removal-impact.md` 逐项）。
