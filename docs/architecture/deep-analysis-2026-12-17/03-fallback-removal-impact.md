# 兜底与兼容逻辑：清单、删除影响与「是否应完全取消兜底」

## 0. 先回答核心问题

**能否通过把问题优化好、消灭所有边缘场景，就不再需要任何兜底？不能。**

原因分三层：

1. **代码内可消灭的**：重复判断、错误吞掉、默认值掩盖异常、没人用的兼容分支——这些是可以用单一校验和明确失败替代的。删掉后行为更诚实，属于应该删的“坏兜底”。
2. **外部边界不可控的**：网络抖动/超时、第三方 API 返回变化、磁盘写满、断电、进程被杀/崩溃、用户旧数据、旧版本浏览器缓存、并发与竞态。任何代码都运行在不可靠的环境上，优化只能降低概率，不能降到零。
3. **语义上必要的**：输入校验、权限判断、原子写、错误响应、超时控制、幂等去重、进程守护——这些看起来像“兜底”，实际是边界契约。删掉会让一个异常直接变成崩溃或数据损坏。

所以正确的原则是：**删掉掩盖根因的兜底，保留清晰定义边界的处理；兼容层要么做一次性数据迁移后删除，要么只为有明确期限的旧版本保留。**

## 1. 兜底逻辑分类

- **A 类·边界契约（不要删）**：校验、鉴权、路径防穿越、timingSafeEqual、原子写、超时、幂等、错误返回、进程 watchdog。
- **B 类·外部容错（无法完全删除，可收敛）**：重试、退避、重连、状态恢复、部分数据降级。
- **C 类·历史兼容（可删，先迁移）**：旧链接、旧缓存键、旧凭据路径、旧格式迁移、旧发布校验、环境变量别名。
- **D 类·掩盖根因的兜底（应删）**：空 catch 静默吞错、损坏文件回退空状态后覆盖、未注册功能的残留分支、测试才养着的死代码。

## 2. 逐项清单与删除影响

| # | 位置 | 类别 | 现状 | 删除/保留的影响 | 建议 |
| --- | --- | --- | --- | --- | --- |
| F1 | `http/static-files.mjs` 6 条 `legacyRedirects` | C | `/group.html`、`/employee.html`、`/progress.html`、`/project-management.html` 等旧书签重定向 | 删除后旧书签 404；现有历史决定（FEAT-002、refactoring-log）要求保留 | 保留；若下线，同步删 `FeishuApp` 的 `legacyGroup` |
| F2 | `FeishuApp.tsx` `legacyGroup` | C | `?view=group` 无 `roomId` 时自动打开第一个未归档群 | 删除后旧群链停在空页；与 F1 必须同批处理 | 与 F1 同决定 |
| F3 | `features/usage-monitor/hooks/useUsageMonitor.ts` `LEGACY_CACHE_KEY` | C | 读取旧键 `codex-collab:fusheng-usage` | 删除后老浏览器首次进入用量页多一次加载，不影响数据 | 可删 |
| F4 | `features/project-directory/data/conversationPins.ts` `legacyKey` + 服务端 `legacy` 数组迁移 | C | 把旧 localStorage 置顶一次性上传到服务端，成功后清空本地键 | 删除后只影响未迁移的老浏览器置顶；一次迁移逻辑本身很短 | 可保留一个版本后删 |
| F5 | `external-assistant/access.mjs` 旧顶层凭据格式 | C | 老 `runtime/external-assistant-access.json` 顶层 credential 映射为助手 `00` | 删除后老外部接入失效，需要在文件内直接升级 | 先确认无旧接入再删 |
| F6 | `usage-monitor/fusheng-usage-service.mjs` `legacyCredentialsFile` | C | 读取旧 Windows 目录 `FushengUsageMonitor/credentials.json` | 删除后仅影响未重新保存凭据的旧 Windows 安装 | 确认旧安装已迁移后删 |
| F7 | `image-generation/configured-image-client.mjs` `mode === "legacy"`、`defaultLegacyModel` | C | 环境变量可切回旧生图客户端；`LYNN_IMAGE_*` 别名在 FEAT-015 明确要求保留 | 删 `legacy` 分支不影响默认 `flare` 路径；删 `LYNN_*` 会破坏已部署环境变量 | 保留 `LYNN_*`；`legacy` 模式需确认无人使用 |
| F8 | `scripts/negus-releases.mjs` legacy 发布校验（`remote-room-demo.mjs` 入口） | C | 校验旧版发布快照 | `runtime/releases` 仍存在多条旧格式快照，删除后这些快照无法通过校验/回退 | 等旧快照清理完再删 |
| F9 | `external-assistant/legacy-task-ledger.mjs` 与 `task-queries.mjs` 合并 | C | 读取 `runtime/external-work/ledger.sqlite` 历史任务 | 删除后历史外部任务不再出现于 `task_list`；该 sqlite 文件现存在 | 保留；合并处建议按 id 去重 |
| F10 | `employees/agent-conversation-store.mjs` `conversationKind` 缺省 `"legacy"` 与 legacy 按类查找 | C/数据 | 历史单聊绑定分类，现有数据在用 | 删除会打不开历史员工单聊 | 保留，属数据分类不是兜底 |
| F11 | `models/shared-config-database.mjs` 发现旧 JSON 配置时拒绝覆盖 | A | 旧版 CC Switch 配置未迁移时返回 409 | 删除后可能误在旧文件上新建数据库 | 保留；这是防数据丢失 |
| F12 | `http/access-control.mjs` Cookie 名 `codex_demo_token` | C | 历史命名 | 改名会让现有浏览器 Cookie 失效一次，需重新带 token 进入 | 可改，需一次性迁移 |
| F13 | `scripts/negus-releases.mjs` 等旧回退桥接 | C | 需求记录 FEAT-009 描述的 `scripts/negus-legacy-task-bridge.mjs`、`ui-feishu/kernel/task-kernel.mjs` 在当前仓库不存在 | 说明该回退兼容路径代码已不在仓库，文档与测试（`release-transition.test.mjs`）悬空 | 需要确认是恢复还是更新文档与测试 |
| F14 | `windows/server/dot/*` + `ui-feishu/shared/features/dot/*` | 断链 | Dot 需求说已上线，但路由与工具没注册，前端没有入口 | 删除会让已记录的 2026-12-14 功能从代码中消失 | 先决策恢复接入还是删除 |
| F15 | `conversationBatch.ts`、`isNearBottom`、`catalogDefaultEffort` | D | 无生产调用（前两者测试才引用，最后一个仅测试引用） | 删除不影响用户，只需同步删/改对应测试 | 可删 |
| F16 | 29 处空 `catch {}` | D/A 混合 | 多数为可选探测、回滚、日志；少数把状态文件读取错误吞掉（`publication-store.mjs:13`、`context-management-service.mjs:39`） | 删除“吞错”改为显式失败可避免损坏文件被覆盖成空；但清理、回滚处的 catch 需要保留保证主流程 | 分类处理，不搞一刀切 |
| F17 | `main.mjs` 默认绑定 `0.0.0.0` 与 `?token=` 传参 | B/A | 局域网可由他人访问、token 可出现在 URL | 改默认绑定或去掉 query token 会影响现有公网/分享入口，需要同时改前端与运维配置 | 设计决定，先评估影响面 |
| F18 | 进程崩溃无 `uncaughtException` 处理，由 watchdog 拉起 | B | `scripts/negus-watchdog.mjs` + launchd | 删除 watchdog 后异常退出不再自恢复；保留更稳 | 保留 |
| F19 | 多个 store 的 `fallback` 读档默认值 | D | 读档失败（非 ENOENT）多数会抛出；文件损坏回退默认、后续写回覆盖 | 改成“备份损坏文件再提示”可避免丢失历史 | 改为显式错误+备份 |

## 3. 按“用户实际会发生什么”判断

- **删掉 F3/F4/F12**：用户感知是首次打开稍慢或重新置顶一次，无数据丢失。
- **删掉 F1/F2**：老链接直接打不开，需要用户改书签。
- **删掉 F5/F6**：旧接入/旧 Windows 凭据要重新配置。
- **删掉 F7 的 legacy 模式**：只有人为设置 `NEGUS_IMAGE_PROVIDER_MODE=legacy` 的部署受影响。
- **删掉 F8**：旧发布快照无法校验/回退，影响运维。
- **删掉 F9/F10**：历史记录消失或旧员工单聊打不开，不建议。
- **删掉 F11**：可能覆盖旧配置，禁止。
- **删掉 F15**：用户无感知。

## 4. 「就不应该有任何兜底」的落地方式

如果目标是“不要兜底”，可以把它改写成三条可执行的工程约束：

1. **单一校验**：每个输入只在一个地方校验（HTTP 入口或业务函数），不再“前端一次、后端一次、MCP 再一次”各自造兜底。
2. **明确失败，不静默降级**：失败返回可定位错误并保留原数据；禁止 `catch {}` 后继续写空状态。损坏文件先备份再报错。
3. **一次性迁移替代长期兼容**：旧缓存键、旧凭据、旧链接用发布期迁移脚本或版本号一次性清掉，代码里不长期留两套路径。

真正删不掉的只有“环境边界”：网络、磁盘、进程、第三方服务。对这些应该用外部的重试/守护/超时，而不是每个业务函数里各写一套兜底。

## 5. 本次未核实项

- F7 是否有部署在使用 `NEGUS_IMAGE_PROVIDER_MODE=legacy`，未查生产环境。
- F13 的旧回退桥接缺失是否符合预期，未查历史提交。
- F5/F6 是否仍有旧安装依赖，未查本机用户目录。
