# `ui-feishu/shared/shared/hooks/useEdgeBounce.ts`

> 审计日期：2026-12-27 · 50 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：通用前端基础设施

## 作用

滚动到边界时用 WAAPI 做短距离回弹，并尊重减少动态效果。

## 接口与依赖

- 本地导入：无
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ConversationView.tsx`、`ui-feishu/shared/features/group-chat/components/MessageTimeline.tsx`、`ui-feishu/shared/features/project-directory/components/ConversationList.tsx`
- 导出：`useEdgeBounce`

## 行为与动效接入

- `Web Animations API`：第 21 行。

## 可能冲突与精简点

- 直接调用 WAAPI 且使用字面时长/曲线，未从主题令牌读取时会在主题调整后脱节。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/shared/hooks/useEdgeBounce.ts`。
- 结论依据：完整读取该文件（50 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
