# `ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx`

> 审计日期：2026-12-27 · 214 行 · 角色：React UI 组件 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

「单聊对话的读取、渲染、输入、发送、队列与操作」中的React UI 组件页面/控件，主要导出 `MarkdownContent, CollapsedMarkdown, ContentRenderer, RenderedImage`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/conversations/data/conversationSnapshot.ts`、`ui-feishu/shared/features/conversations/rendering/RenderedImage.tsx`、`ui-feishu/shared/features/conversations/rendering/RenderedImage.tsx`、`ui-feishu/shared/features/conversations/model/types.ts`、`ui-feishu/shared/shared/api/http.ts`、`ui-feishu/shared/features/conversations/rendering/ContentRenderer.module.css`、`ui-feishu/shared/components/CodeBlock.tsx`、`ui-feishu/shared/components/MermaidBlock.tsx`、`ui-feishu/shared/shared/api/conversationScope.ts`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ChatWorkspace.tsx`、`ui-feishu/shared/features/conversations/components/ConversationView.tsx`、`ui-feishu/shared/features/desktop/EditableDesktop.tsx`、`ui-feishu/shared/features/status-panel/WorkOutputs.tsx`
- 导出：`MarkdownContent`、`CollapsedMarkdown`、`ContentRenderer`、`RenderedImage`

## 可能冲突与精简点

- 未发现独立的关键帧或全局样式覆盖；重点复用的是构件的共同主题类，保持现状即可。

## 可删减评估

- 未发现其他 UI 文件引用以下符号，可收窄 export（保留函数本身，当前行为不变）：`MarkdownContent`.

## 证据

- 文件：`ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx`。
- 结论依据：完整读取该文件（214 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
