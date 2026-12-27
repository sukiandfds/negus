# `ui-feishu/src/AppRail.tsx`

> 审计日期：2026-12-27 · 94 行 · 角色：React UI 组件 · 所属：应用入口与主壳层

## 作用

主导航和移动端导航抽屉：栏项、插件入口、主题选择、设置，以及抽屉退出保留。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/settings/ThemeChoices.tsx`、`ui-feishu/shared/shared/hooks/useMotion.ts`、`ui-feishu/src/plugins.tsx`、`ui-feishu/shared/components/Avatar.tsx`、`ui-feishu/shared/shared/hooks/useDismissibleLayer.ts`、`ui-feishu/shared/features/project-directory/model/workspaceTypes.ts`
- 被以下文件引用：`ui-feishu/src/FeishuApp.tsx`
- 导出：`AppRail`

## 行为与动效接入

- `usePresence（进入/退出保留）`：第 2, 35 行。

## 可能冲突与精简点

- 未发现独立的关键帧或全局样式覆盖；重点复用的是构件的共同主题类，保持现状即可。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/src/AppRail.tsx`。
- 结论依据：完整读取该文件（94 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
