# `ui-feishu/shared/features/conversations/state/conversationStore.ts`

> 审计日期：2026-12-27 · 502 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

单聊线程状态中心：读取/提交/失效/更新、执行状态合并与订阅。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/conversations/state/executionOrder.ts`、`ui-feishu/shared/features/conversations/state/executionOrder.ts`、`ui-feishu/shared/features/conversations/data/conversationSnapshot.ts`、`ui-feishu/shared/features/conversations/state/historyMerge.ts`、`ui-feishu/shared/features/goals/model/types.ts`、`ui-feishu/shared/features/conversations/model/types.ts`、`ui-feishu/shared/features/conversations/state/initialConversation.ts`、`ui-feishu/shared/features/execution/hooks/useCodexExecution.ts`、`ui-feishu/shared/features/context-management/hooks/useContextManagement.ts`、`ui-feishu/shared/features/conversations/data/conversationApi.ts`、`ui-feishu/shared/features/conversations/state/conversationMerge.ts`、`ui-feishu/shared/features/conversations/state/optimisticMessage.ts`
- 被以下文件引用：`ui-feishu/shared/features/context-management/hooks/useContextManagement.ts`、`ui-feishu/shared/features/conversations/hooks/useConversationSession.ts`、`ui-feishu/shared/features/conversations/hooks/useFollowUpQueue.ts`、`ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts`、`ui-feishu/shared/features/execution/hooks/useCodexExecution.ts`、`ui-feishu/shared/features/goals/hooks/useThreadGoal.ts`、`ui-feishu/shared/features/project-directory/hooks/usePageSnapshot.ts`、`ui-feishu/shared/features/project-directory/hooks/useProjectDirectory.ts`、`ui-feishu/shared/features/project-directory/model/conversationDirectory.ts`、`ui-feishu/shared/features/project-directory/model/conversationDirectory.ts`、`ui-feishu/shared/features/status-panel/focus/FocusControl.tsx`、`ui-feishu/shared/features/status-panel/focus/useFocus.ts`
- 导出：`ThreadSnapshot`、`ConversationStore`、`newerExecution`、`terminalExecution`

## 行为与动效接入

- `setTimeout`：第 99, 221 行。

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/conversations/state/conversationStore.ts`。
- 结论依据：完整读取该文件（502 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
