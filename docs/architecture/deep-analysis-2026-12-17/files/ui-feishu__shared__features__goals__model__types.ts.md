# ui-feishu/shared/features/goals/model/types.ts

- 行数：25
- 概括：导出 goalStatusLabels、nextGoalStatus、goalElapsedSeconds、goalCompletionKey

## 导出

- `const goalStatusLabels` : Record<GoalStatus, string> = {
- `const nextGoalStatus` = (status: GoalStatus): EditableGoalStatus | null =>
- `const goalElapsedSeconds` = (goal: ThreadGoal, now: number) => Math.max(0,
- `const goalCompletionKey` = (goal: ThreadGoal) => JSON.stringify([goal.createdAt, goal.updatedAt, goal.objective]);

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
