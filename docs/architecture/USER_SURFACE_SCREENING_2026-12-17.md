# 用户视角：冲突、多余兜底与可删逻辑筛查（2026-12-17）

只读筛查，未改代码，未运行测试。顺序：用户能看到什么 → 代码事实 → 需求记录 → 处置建议。

## 一、冲突与断链

### C1 Dot 个人助理：需求记录写明已上线，当前产品没有入口

- **用户看到：** 导航只有“消息、工作伙伴、任务、设置”，没有 Dot；旧 `view=dot` 链接被改写成消息页。
- **证据：**
  - `ui-feishu/src/AppRail.tsx` 的 `nav` 不含 Dot。
  - `ui-feishu/src/FeishuApp.tsx:173` 把 `next === 'dot'` 改写为 `messages`。
  - `ui-feishu/shared/features/dot/` 6 个文件没有任何外部 import。
  - `windows/server/dot/` 4 个模块中，`createDotRoutes`、`registerDotTools` 没有被 `main.mjs` 或 `request-handler.mjs` 引用。
  - 通用 MCP 目录里没有 `dot_briefing`、`dot_follow`、`dot_ongoing_*`。
  - 正在运行的版本 `runtime/releases/1797437600877-eacec280` 的 `ui-feishu/dist` 同样不含“持续事项/个人助理/dot_briefing”字样。
- **与记录冲突：** `docs/project-management/items/FEAT-028/`（状态 in_progress）记录 2026-12-14 已上线简报、关注和持续事项，含真实 MCP 与浏览器验收；当前代码和运行版本均未接入。
- **影响：** 用户用不到 Dot；MCP 助手也调用不到 Dot 工具。
- **需要您决定：** 恢复接入（补回导航、路由和工具注册），还是把 FEAT-028 记录改回“未上线”。

### C2 旧群聊链接有两层转换

`/group.html` 先被 `http/static-files.mjs` 重定向为 `/?view=group`，再由 `FeishuApp.tsx` 的 `legacyGroup` 自动选中第一个未归档群聊。两层都在时行为一致，但只删一层会留下另一层空转。处理时两层一起决定。

## 二、多余兜底与兼容层

| 位置 | 用户影响 | 依据 | 建议 |
| --- | --- | --- | --- |
| `http/static-files.mjs` 的 6 条 legacyRedirects | 旧书签 `group.html`、`employee.html`、`progress.html`、`project-management.html` 仍能用 | FEAT-002、`refactoring-log.md` 明确要求旧入口继续可用 | 保留 |
| `ui-feishu/src/FeishuApp.tsx` 的 `legacyGroup` | 无 `roomId` 的旧群聊链接自动开第一个群 | 配合上一条旧书签 | 与旧链接同批决定 |
| `usage-monitor/hooks/useUsageMonitor.ts` 读 `codex-collab:fusheng-usage` | 仅老浏览器缓存还能命中一次 | 新键已是 `negus:fusheng-usage` | 可删，老用户只是首次多一次加载 |
| `fusheng-usage-service.mjs` 的 `legacyCredentialsFile` | Windows 旧目录里的凭据仍能被读到 | 由 `main.mjs:377` 传入 | 如不再支持旧 Windows 安装可删 |
| `external-assistant/access.mjs` 顶层旧凭据迁移 | 老版本接入文件仍能识别 | 旧格式作 `00` 号助手 | 确认没有旧接入后可删 |
| `image-generation` 的 `mode === "legacy"`、`defaultLegacyModel` | 环境变量可切回旧生图供应商 | `image-settings.test.mjs` 覆盖；`LYNN_IMAGE_*` 别名在 FEAT-015 明确保留 | 环境别名保留；`legacy` 模式只在仍有旧部署依赖时保留 |
| `scripts/negus-releases.mjs` 的 legacy 发布校验 | 旧版发布仍可核对与回退 | `runtime/releases/*/release.json` 仍有多条旧格式 | 保留到旧发布快照清理完 |
| `external-assistant/legacy-task-ledger.mjs` | 外部助手历史任务列表仍能显示旧账本记录 | `runtime/external-work/ledger.sqlite` 存在 | 保留 |
| `agent-conversation-store.mjs` 的 `conversationKind: "legacy"` | 员工历史单聊仍能打开 | 现有绑定数据分类 | 保留 |
| `ui-feishu/shared/features/device/SystemPanel.tsx` 的 `legacySection` 类名 | 无 | 仅样式命名 | 纯改名，可随其他改动顺手 |

## 三、可删除候选

按“确认无引用”到“需先决策”排序：

1. `ui-feishu/shared/features/conversations/state/conversationBatch.ts` 整个文件，无生产代码 import，只有 `windows/tests/conversation-batch.test.mjs` 读它，属于测试独自养着的旧实现。
2. `useReturnToBottom.ts` 的 `isNearBottom` 导出，无任何引用；组件内部直接用 `distanceFromBottom`。
3. `windows/server/models/model-catalog.mjs` 的 `catalogDefaultEffort`，仅测试引用，生产代码未调用。
4. Dot 的全部前后端文件与 `AppRail`/`FeishuApp`/`feature-usage` 里的 dot 分支，先等 C1 决定。
5. `macos/` 下 Codex Dream Skin 的 54 个文件，产品定义已写明逐步退出；删除前核对共用脚本与 CI。
6. 仓库杂物：根目录 `xcrun_db`、`windows/tests/xcrun_db`、`D:\project`、两个空目录 `negus-native-check-*`、`.DS_Store`。

## 说明

- 本次未验证运行时行为，C1 依据源码与运行版本文件核对。
