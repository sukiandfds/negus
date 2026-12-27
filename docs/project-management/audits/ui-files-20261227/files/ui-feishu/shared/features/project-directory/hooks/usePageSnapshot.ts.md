# `ui-feishu/shared/features/project-directory/hooks/usePageSnapshot.ts`

> 审计日期：2026-12-27 · 202 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：消息列表目录、分类手势、当前任务快照

## 作用

「消息列表目录、分类手势、当前任务快照」中的TypeScript 数据/逻辑/样式绑定模块，导出 `usePageSnapshot`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/api/http.ts`、`ui-feishu/shared/features/project-directory/model/workspaceTypes.ts`、`ui-feishu/shared/features/group-chat/model/types.ts`、`ui-feishu/shared/features/conversations/data/conversationSnapshot.ts`、`ui-feishu/shared/features/conversations/model/pendingThread.ts`、`ui-feishu/shared/features/conversations/state/conversationStore.ts`、`ui-feishu/shared/features/project-directory/model/conversationDirectory.ts`、`ui-feishu/shared/features/project-directory/data/conversationPins.ts`
- 被以下文件引用：`ui-feishu/src/FeishuApp.tsx`
- 导出：`usePageSnapshot`

## 行为与动效接入

- `setTimeout`：第 129 行。
- `事件监听`：第 36, 37 行。

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/project-directory/hooks/usePageSnapshot.ts`。
- 结论依据：完整读取该文件（202 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
