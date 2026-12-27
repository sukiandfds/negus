# `ui-feishu/shared/features/conversations/components/ProviderSwitchDialog.tsx`

> 审计日期：2026-12-27 · 53 行 · 角色：React UI 组件 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

「单聊对话的读取、渲染、输入、发送、队列与操作」中的React UI 组件页面/控件，主要导出 `ProviderSwitchDialog`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/project-directory/model/workspaceTypes.ts`、`ui-feishu/shared/features/conversations/components/ConversationActions.module.css`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ChatWorkspace.tsx`
- 导出：`ProviderSwitchDialog`

## 行为与动效接入

- `调用原生 showModal`：第 10 行。
- `通过 portal 挂到 body`：第 2, 13 行。

## 可能冲突与精简点

- 自行调用原生 `showModal` 并条件卸载；没有统一的退出保留，关闭形态与共享弹窗不同。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/conversations/components/ProviderSwitchDialog.tsx`。
- 结论依据：完整读取该文件（53 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
