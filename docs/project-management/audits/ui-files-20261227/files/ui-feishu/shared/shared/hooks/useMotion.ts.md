# `ui-feishu/shared/shared/hooks/useMotion.ts`

> 审计日期：2026-12-27 · 43 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：通用前端基础设施

## 作用

动效基础 Hook：读取主题时长、按页面标识运行 WAAPI 淡入、为关闭中的表面保留 DOM 并加 data-exiting。

## 接口与依赖

- 本地导入：无
- 被以下文件引用：`ui-feishu/shared/components/DropdownMenu.tsx`、`ui-feishu/shared/features/context-management/components/ContextControl.tsx`、`ui-feishu/shared/features/conversation-sharing/components/ShareConversationDialog.tsx`、`ui-feishu/shared/features/conversations/components/ChatWorkspace.tsx`、`ui-feishu/shared/features/conversations/components/ConversationActions.tsx`、`ui-feishu/shared/features/conversations/components/ForwardMessageDialog.tsx`、`ui-feishu/shared/features/conversations/components/MessageInput.tsx`、`ui-feishu/shared/features/group-chat/components/GroupWorkspace.tsx`、`ui-feishu/shared/features/models/components/ModelSettingsControl.tsx`、`ui-feishu/shared/features/project-directory/components/ConversationRows.tsx`、`ui-feishu/shared/features/project-directory/hooks/useFilterSwipe.ts`、`ui-feishu/shared/features/settings/SettingsPage.tsx` 等
- 导出：`motionDuration`、`usePageMotion`、`usePresence`

## 行为与动效接入

- `usePresence（进入/退出保留）`：第 27 行。
- `usePageMotion（WAAPI 页面淡入）`：第 12 行。
- `Web Animations API`：第 17 行。
- `data-exiting 退出协议`：第 37 行。

## 可能冲突与精简点

- **usePageMotion 重入风险**：identity 连续变化时 cleanup 会 `cancel()` 旧 WAAPI 再新建，旧动画当前 opacity 被丢弃并重新从 0.62 开始，快速切换会出现闪暗/双淡入。
- **usePresence 退场依赖 CSS**：设置 `data-exiting` 后要求根元素发出 animationend；若全局 `animation` 被更具体规则覆盖或元素无动画，节点不会自动清理。
- **减少动效判断是一次性读取**：`reduced()` 每次调用会读取当前媒体查询，但已启动的 WAAPI 不会在系统偏好变化时取消。
- **可直接合并**：动画时长解析和 idle 判断很通用，可扩展为统一的 `motion({enter,exit})`，减少各组件自写 setTimeout/WAAPI。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/shared/hooks/useMotion.ts`。
- 结论依据：完整读取该文件（43 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
