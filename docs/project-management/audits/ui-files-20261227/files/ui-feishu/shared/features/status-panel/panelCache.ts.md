# `ui-feishu/shared/features/status-panel/panelCache.ts`

> 审计日期：2026-12-27 · 129 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：对话详情、活动、话题记录和目标

## 作用

对话详情数据的 IndexedDB/内存缓存、版本增量合并、SSE 信号和展开状态持久化。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/state/cacheContent.ts`、`ui-feishu/shared/shared/state/storage.ts`、`ui-feishu/shared/features/conversations/data/conversationSnapshot.ts`、`ui-feishu/shared/shared/api/http.ts`、`ui-feishu/shared/shared/api/projectEvents.ts`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ChatWorkspace.tsx`、`ui-feishu/shared/features/status-panel/StatusPanel.tsx`、`ui-feishu/shared/features/status-panel/WorkOutputs.tsx`、`ui-feishu/shared/features/status-panel/focus/FocusActivity.tsx`、`ui-feishu/shared/features/status-panel/focus/useFocus.ts`
- 导出：`usePanelSignal`、`useWarmPanelCache`、`usePanelRows`、`usePanelExpansion`

## 行为与动效接入

- `setTimeout`：第 79 行。

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/status-panel/panelCache.ts`。
- 结论依据：完整读取该文件（129 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
