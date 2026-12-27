# `ui-feishu/shared/features/group-chat/components/MessageTimeline.tsx`

> 审计日期：2026-12-27 · 329 行 · 角色：React UI 组件 · 所属：群聊快照、消息、成员、发送、编辑与转发

## 作用

群聊时间线：复用单聊 Message 行、历史前后补载、定位、未读数、回到底部和键盘/滚动状态。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/hooks/useEdgeBounce.ts`、`ui-feishu/shared/features/execution/components/ExecutionTimeline.tsx`、`ui-feishu/shared/components/JumpToLatest/JumpToLatest.tsx`、`ui-feishu/shared/components/JumpToLatest/useReturnToBottom.ts`、`ui-feishu/shared/features/conversations/components/ConversationView.tsx`、`ui-feishu/shared/features/conversations/state/optimisticMessage.ts`、`ui-feishu/shared/features/conversations/model/types.ts`、`ui-feishu/shared/features/execution/model/types.ts`、`ui-feishu/shared/features/group-chat/model/types.ts`、`ui-feishu/shared/features/group-chat/components/MessageTimeline.module.css`
- 被以下文件引用：`ui-feishu/shared/features/group-chat/components/GroupWorkspace.tsx`
- 导出：`groupSessionMessage`、`MessageTimeline`

## 行为与动效接入

- `setTimeout`：第 238 行。

## 可能冲突与精简点

- **数据属性没有样式落点**：`data-focused` 在当前 CSS 中没有对应规则，定位到消息后的 1600ms 高亮不会显示。`highlightedId` 与定时器可随样式一起删除或补成主题级高亮。
- **共享消息样式带出动画**：复用单聊 `Message` 时群聊没有被 `.chat-surface .message` 覆盖，因此 `message-in` 在群聊仍执行；与单聊（禁用）不一致。群聊复用 `ConversationView` 的滚动区/跳转样式，改单聊模块会影响群聊。

## 可删减评估

- 未发现其他 UI 文件引用以下符号，可收窄 export（保留函数本身，当前行为不变）：`groupSessionMessage`.

## 证据

- 文件：`ui-feishu/shared/features/group-chat/components/MessageTimeline.tsx`。
- 结论依据：完整读取该文件（329 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
