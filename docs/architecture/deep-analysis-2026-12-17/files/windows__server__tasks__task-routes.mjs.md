# windows/server/tasks/task-routes.mjs

- 行数：86
- 概括：导出 tasksWithDelivery、sourceTaskRows、runTaskAction、createTaskRoutes

## 依赖

- `../conversations/links.mjs`
- `../http/request-utils.mjs`

## 导出

- `function tasksWithDelivery` (service, room) {
- `function sourceTaskRows` (kernel, input, source, room) {
- `function runTaskAction` (agentTasks, { service, roomId }, taskId, action, actor) {
- `function createTaskRoutes` ({ roomDirectory, multiAgentDirectory, agentTasks, employeeProjectDirectory }) {

## 内部/顶层函数

- `relatedTo`
- `withTaskDetails`

## 接口路径

- `/api/tasks`
- `/api/tasks/action`
- `/api/tasks/register-existing`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
