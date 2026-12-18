# windows/server/external-assistant/project-data.mjs

- 行数：89
- 概括：导出 projectThread、missingProjectThread、missingProjectEmployee、projectMismatchMessage、projectsFor、conversationBinding

## 依赖

- `./access.mjs`

## 导出

- `const projectThread` = (p, id) => id && p.conversations?.find(row => row.threadId === id
- `const missingProjectThread` = id => Object.assign(denied(), { missingProjectThread: id });
- `const missingProjectEmployee` = id => Object.assign(denied(), { missingProjectEmployee: id });
- `function projectMismatchMessage` (project, projects, error) {
- `function projectsFor` (directory, allowed = () => true) {
- `const conversationBinding` = (project, row) => ({
- `const assistantSource` = (project, ctx) => ({
- `function projectData` ({ tasks, artifacts, roomDirectory, multiAgentDirectory }) {

## 内部/顶层函数

- `projectConversations`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
