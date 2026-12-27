# `ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts`

> 审计日期：2026-12-27 · 394 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

单聊的总 Hook：组合目录、草稿、模型、上下文、执行、发送、队列、实时事件并对外返回统一状态与动作。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/conversations/hooks/useConversationModel.ts`、`ui-feishu/shared/shared/api/conversationScope.ts`、`ui-feishu/shared/shared/model/media.ts`、`ui-feishu/shared/shared/model/realtime.ts`、`ui-feishu/shared/features/context-management/hooks/useContextManagement.ts`、`ui-feishu/shared/features/execution/data/executionApi.ts`、`ui-feishu/shared/features/execution/hooks/useCodexExecution.ts`、`ui-feishu/shared/features/execution/model/types.ts`、`ui-feishu/shared/features/conversations/data/conversationApi.ts`、`ui-feishu/shared/features/conversations/realtime/useConversationEvents.ts`、`ui-feishu/shared/features/conversations/state/initialConversation.ts`、`ui-feishu/shared/features/conversations/state/conversationStore.ts` 等
- 被以下文件引用：`ui-feishu/shared/features/desktop/WorkspacePanel.tsx`、`ui-feishu/shared/features/project-directory/model/workspaceTypes.ts`、`ui-feishu/src/FeishuApp.tsx`
- 导出：`useProjectConversations`

## 行为与动效接入

- `setTimeout`：第 78 行。

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts`。
- 结论依据：完整读取该文件（394 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
