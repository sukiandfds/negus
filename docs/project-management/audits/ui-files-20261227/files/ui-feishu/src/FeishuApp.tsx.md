# `ui-feishu/src/FeishuApp.tsx`

> 审计日期：2026-12-27 · 438 行 · 角色：React UI 组件 · 所属：应用入口与主壳层

## 作用

应用总装配：共享数据与导航状态、单聊/群聊/插件/设置页面组合、移动端前进退后动画和浮层挂载。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/hooks/useMotion.ts`、`ui-feishu/shared/shared/api/recordUse.ts`、`ui-feishu/shared/shared/api/projectEvents.ts`、`ui-feishu/shared/features/models/model/modelDefaults.ts`、`ui-feishu/shared/features/conversations/model/chatRoute.ts`、`ui-feishu/shared/features/conversations/hooks/useThreadResidency.ts`、`ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts`、`ui-feishu/shared/features/project-directory/hooks/useProjectDirectory.ts`、`ui-feishu/shared/features/conversations/components/SecretInputDialog.tsx`、`ui-feishu/shared/features/conversations/components/UserInputDialog.tsx`、`ui-feishu/shared/features/agent-sharing/navigation/openAgentConversation.ts`、`ui-feishu/shared/components/LazyPage.tsx` 等
- 被以下文件引用：`ui-feishu/src/main.tsx`
- 导出：`FeishuApp`

## 行为与动效接入

- `usePresence（进入/退出保留）`：第 1, 283 行。
- `requestAnimationFrame`：第 207 行。
- `Web Animations API`：第 116 行。
- `事件监听`：第 125, 168, 169, 210 行。
- `JSX 内联 style`：第 354 行。

## 可能冲突与精简点

- **WAAPI 与 CSS/主题动画叠加**：移动端在 `useLayoutEffect` 中对 `.chat-surface`/`.message-list` 执行 `page.animate({translate})`，同时 `.chat-workspace` 仍命中 motion.css 的 `ui-fade`；单聊前进同时做滑入和父/子淡入。
- **设置页嵌套淡入**：`.settings-overlay` 命中 ui-fade，`LazyPage` 内 `SettingsPage` 的 `.page` 再淡入，内容区还有 `usePageMotion`；首次打开存在三层 opacity 动画。
- **入场字面量**：移动端关键位移 `100%`/`-24%` 硬编码在 TS，与 CSS 表面动画无共享参数；改变主题曲线时只能读 duration/easing，无法调整位移。
- **保留**：`motionDuration` 用于读取主题变量，`usePresence` 管理设置页退出；目前没有发现该文件未使用的导入。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/src/FeishuApp.tsx`。
- 结论依据：完整读取该文件（438 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
