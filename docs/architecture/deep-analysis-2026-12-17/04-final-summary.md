# Negus 全量代码分析汇总（2026-12-17）

## 1. 交付了什么

按用户要求，本次对 Negus 自有代码做全量静态分析，并逐级落成文档：

- **逐文件分析**：`files/` 下 746 份，每份一个源文件，含行数、用途概括、依赖、导出、接口路径、环境变量、注册工具。
- **逐文件夹总结**：`folders/` 下 177 份，含子树文件数、直接子文件清单、子目录列表。
- **技术架构分析**：`01-architecture.md`。
- **功能逻辑与对应代码**：`02-features.md`。
- **兜底逻辑删除影响评估**：`03-fallback-removal-impact.md`。
- 前期两份筛查：`../RISK_REVIEW_2026-12-17.md`、`../USER_SURFACE_SCREENING_2026-12-17.md`。

范围覆盖：`windows/server`（256 文件）、`ui-feishu/src + shared`、`scripts`、`negus-plugins`、`services/account`、`macos`、`employees`、`windows/tests`。不含 `node_modules`、`dist`、运行时产物与 `.cloudflare` 打包内容。本次不改代码、不运行测试。

## 2. 产品骨架

- 后端组合根：`windows/server/main.mjs`（471 行）装配约 40 个模块、路由、SSE、MCP 与定时器。
- 请求入口：`http/request-handler.mjs` → 鉴权（token/ Cookie）→ 维护门禁 → 用量记录 → 路由模块 → 静态文件。
- 通用 MCP：`external-assistant/`，工具最终经 `invoke.mjs` 调同一批 HTTP 业务处理器，身份由租约/凭据决定。
- 前端：`ui-feishu/src/FeishuApp.tsx` 单页应用，28 个 `shared/features/*` 业务域，统一按 `components/hooks/model/data/state` 分层。
- 持久化：`runtime/` 下 JSON / JSONL / SQLite；`persistence/json-file.mjs` 提供原子写与写链。

## 3. 最需要处理的问题（按影响排序）

1. **Dot 个人助理断链（P0，冲突）**：FEAT-028 记录 2026-12-14 已上线，但当前源码与运行版本均无入口、无路由注册、无 MCP 工具；前后端 10 个文件成为不可达代码。需要决定恢复接入还是回退记录。
2. **回退兼容桥接缺失（P1，冲突）**：FEAT-009 描述的 `scripts/negus-legacy-task-bridge.mjs`、`ui-feishu/kernel/task-kernel.mjs` 不在仓库，但 `windows/tests/release-transition.test.mjs` 仍在引用。
3. **导航“工作伙伴”与“通讯录”同指 `employees`**：点击任一后两项同时高亮；`AppRail.tsx` 中“工作台”置灰，而设置里同名“工作台”可用。
4. **页面上有两页同源**：设置里的“项目管理”和“项目进度”都解析同一批需求文档（`project-management/store.mjs` 321 行、`project-progress/store.mjs` 214 行），展示区块重叠。
5. **可删死代码**：`conversationBatch.ts`（仅测试引用）、`isNearBottom`、`catalogDefaultEffort`；`macos/` 已决定退出的 Dream Skin 54 文件；仓库杂物（`xcrun_db`×2、`D:\project`、空 `negus-native-check-*`、`ui-feishu/runtime/` 本地产物）。
6. **兼容层**：旧链接重定向、旧 localStorage 置顶迁移、旧用量缓存键、旧 Windows 凭据路径、旧外部接入凭据格式、`LYNN_IMAGE_*` 环境别名、legacy 生图模式、旧发布快照校验、旧任务 SQLite 账本。逐项删除影响见 `03-fallback-removal-impact.md`。
7. **安全性/健壮性（继承第一轮）**：默认监听 `0.0.0.0` + query token + 无限速；损坏 JSON 静默回退空状态后再覆盖；29 处空 `catch`。

## 4. 关于“是否还需要兜底”

结论：**不能完全取消，但可以删掉绝大多数“坏兜底”。**

- 代码可控的问题（校验遗漏、错误吞掉、重复判断、双路径）应通过单一校验和明确失败消除。
- 外部环境（网络、磁盘、进程崩溃、第三方接口、旧数据）不可控，必须有边界处理（超时、原子写、幂等、进程守护）。
- 长期兼容层应改为一次性迁移，避免永久双路径。
- 分类清单与逐项影响见 `03-fallback-removal-impact.md`。

## 5. 阅读与核对说明

- 逐文件文档由脚本读取每个源文件后提取（导入、导出、路由、环境变量等），属静态结构记录，不等同于逐行人工精读。
- 14 个核心功能链路与全部兜底项经过人工核对（见 `01`、`02`、`03`）。
- 未运行测试、未验证运行时行为；涉及生产环境使用情况（如 legacy 生图模式是否启用、旧接入是否存在）在报告中标注为未核实。

## 6. 用户要求记录

用户在 2026-12-17 要求：技术架构分析要超级详细，包含各功能逻辑与对应代码；评估删除兜底逻辑；论证能否通过优化消除边缘场景；每读一份文件写一份，每一个文件夹写一份总结，最后写详细汇总；并要求记住这一要求。本文件集即按此要求生成，后续同类分析沿用此结构。
