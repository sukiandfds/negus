# `ui-feishu/shared/features/status-panel/StatusPanel.tsx`

> 审计日期：2026-12-27 · 137 行 · 角色：React UI 组件 · 所属：对话详情、活动、话题记录和目标

## 作用

对话详情抽屉：活动/日程/信息页签、话题与执行步骤、运行任务、停止操作及滑入退出。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/state/storage.ts`、`ui-feishu/shared/features/status-panel/focus/FocusActivity.tsx`、`ui-feishu/shared/shared/format/dateTime.ts`、`ui-feishu/shared/shared/hooks/useDismissibleLayer.ts`、`ui-feishu/shared/features/status-panel/TopicDetails.tsx`、`ui-feishu/shared/components/SmallTag.tsx`、`ui-feishu/shared/features/status-panel/panelCache.ts`、`ui-feishu/shared/shared/api/recordUse.ts`、`ui-feishu/shared/shared/api/http.ts`、`ui-feishu/shared/features/execution/components/ExecutionTimeline.tsx`、`ui-feishu/shared/features/desktop/AutomationsWidget.tsx`、`ui-feishu/shared/features/goals/model/types.ts` 等
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ConversationDetails.tsx`
- 导出：`StatusPanel`

## 可能冲突与精简点

- **点击定位使用硬编码 smooth？** 实际由 `ProjectStatusControl` 执行；本组件话题/活动复用 `details` 与 motion.css 展开动画；运行中 `sp-running` 没有 Pulse，由 ActivitySteps 负责。
- **重复的状态来源**：`sp-body key={tab}` 每次切 tab 重挂载，motion.css 会重新播 `.sp-body` ui-fade；内容和状态可保留，但视觉会重复淡入。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/status-panel/StatusPanel.tsx`。
- 结论依据：完整读取该文件（137 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
