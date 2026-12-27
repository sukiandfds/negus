# `ui-feishu/shared/features/context-management/components/ContextControl.tsx`

> 审计日期：2026-12-27 · 121 行 · 角色：React UI 组件 · 所属：上下文用量、压缩与自动压缩阈值

## 作用

「上下文用量、压缩与自动压缩阈值」中的React UI 组件页面/控件，主要导出 `ContextControl`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/hooks/useMotion.ts`、`ui-feishu/shared/shared/hooks/useDismissibleLayer.ts`、`ui-feishu/shared/features/context-management/model/types.ts`、`ui-feishu/shared/features/context-management/components/ContextControl.module.css`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ConversationComposer.tsx`
- 导出：`ContextControl`

## 行为与动效接入

- `usePresence（进入/退出保留）`：第 1, 32 行。
- `JSX 内联 style`：第 79 行。

## 可能冲突与精简点

- 存在内联样式；静态视觉样式应留在统一主题/组件类，内联仅保留动态几何/数据颜色。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/context-management/components/ContextControl.tsx`。
- 结论依据：完整读取该文件（121 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
