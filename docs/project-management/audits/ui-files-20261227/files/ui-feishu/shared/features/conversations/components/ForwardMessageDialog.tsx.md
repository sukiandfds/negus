# `ui-feishu/shared/features/conversations/components/ForwardMessageDialog.tsx`

> 审计日期：2026-12-27 · 70 行 · 角色：React UI 组件 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

「单聊对话的读取、渲染、输入、发送、队列与操作」中的React UI 组件页面/控件，主要导出 `ForwardMessageTarget, ForwardMessageDialog`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/hooks/useMotion.ts`、`ui-feishu/shared/features/conversations/components/ConversationActions.module.css`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ChatWorkspace.tsx`、`ui-feishu/shared/features/group-chat/components/GroupWorkspace.tsx`
- 导出：`ForwardMessageTarget`、`ForwardMessageDialog`

## 行为与动效接入

- `usePresence（进入/退出保留）`：第 1, 45 行。
- `调用原生 showModal`：第 42 行。
- `通过 portal 挂到 body`：第 3, 48 行。

## 可能冲突与精简点

- 未发现独立的关键帧或全局样式覆盖；重点复用的是构件的共同主题类，保持现状即可。

## 可删减评估

- 未发现其他 UI 文件引用以下符号，可收窄 export（保留函数本身，当前行为不变）：`ForwardMessageTarget`.

## 证据

- 文件：`ui-feishu/shared/features/conversations/components/ForwardMessageDialog.tsx`。
- 结论依据：完整读取该文件（70 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
