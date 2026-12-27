# `ui-feishu/shared/features/status-panel/TopicDetails.tsx`

> 审计日期：2026-12-27 · 121 行 · 角色：React UI 组件 · 所属：对话详情、活动、话题记录和目标

## 作用

「对话详情、活动、话题记录和目标」中的React UI 组件页面/控件，主要导出 `MatterRow, Topic, TopicText, Requirement, TopicActions, ExpandableMatter, PeriodTopics, topicGroup`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/components/SmallTag.tsx`、`ui-feishu/shared/shared/format/dateTime.ts`、`ui-feishu/shared/shared/format/dateTime.ts`
- 被以下文件引用：`ui-feishu/shared/features/status-panel/StatusPanel.tsx`、`ui-feishu/shared/features/status-panel/focus/FocusActivity.tsx`
- 导出：`MatterRow`、`Topic`、`TopicText`、`Requirement`、`TopicActions`、`ExpandableMatter`、`PeriodTopics`、`topicGroup`

## 可能冲突与精简点

- 未发现独立的关键帧或全局样式覆盖；重点复用的是构件的共同主题类，保持现状即可。

## 可删减评估

- `Topic` 等类型仅提供编译约束，保留；没有发现可直接删除的交互代码。

## 证据

- 文件：`ui-feishu/shared/features/status-panel/TopicDetails.tsx`。
- 结论依据：完整读取该文件（121 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
