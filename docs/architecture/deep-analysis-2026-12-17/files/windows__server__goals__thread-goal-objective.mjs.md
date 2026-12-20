# windows/server/goals/thread-goal-objective.mjs

- 行数：63
- 概括：导出 goalFilePrefix、readThreadGoal、readPersistedThreadGoal、materializeGoalObjective、expandGoalObjective、requestThreadGoal

## 依赖

- `node:crypto`
- `node:fs/promises`
- `node:path`

## 导出

- `const goalFilePrefix` = "Read the Codex goal objective file at ";
- `const readThreadGoal` = async (client, threadId, root, options) => {
- `const readPersistedThreadGoal` = async (threadId, root) => {
- `const materializeGoalObjective` = async (objective, root) => {
- `const expandGoalObjective` = async (goal, root) => {
- `function requestThreadGoal` (client, threadId, root, method, patch = {}, options) {

## 存储键/事件名

- `node:crypto`
- `node:path`
- `node:sqlite`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
