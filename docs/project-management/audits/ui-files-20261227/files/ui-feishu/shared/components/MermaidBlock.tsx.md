# `ui-feishu/shared/components/MermaidBlock.tsx`

> 审计日期：2026-12-27 · 57 行 · 角色：React UI 组件 · 所属：共享 UI 组件

## 作用

「共享 UI 组件」中的React UI 组件页面/控件，主要导出 `MermaidBlock`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/components/CodeBlock.tsx`、`ui-feishu/shared/components/CodeBlock.module.css`、`ui-feishu/shared/components/DiagramViewer.tsx`
- 被以下文件引用：`ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx`
- 导出：`MermaidBlock`

## 行为与动效接入

- `setTimeout`：第 24 行。

## 可能冲突与精简点

- **固定延迟渲染**：250ms debounce 用于渲染，属于性能而非动效；切换主题时 Mermaid 固定 `theme: dark`，图表不会被主题变体同步，这是主题一致性风险。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/components/MermaidBlock.tsx`。
- 结论依据：完整读取该文件（57 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
