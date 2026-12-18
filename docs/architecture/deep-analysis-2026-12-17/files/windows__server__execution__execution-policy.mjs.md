# windows/server/execution/execution-policy.mjs

- 行数：53
- 概括：导出 allowProjectMcp、withProjectAccess、initializeTransport、isProjectScopedExecution、executionPolicy、turnExecutionPolicy

## 依赖

- `node:async_hooks`
- `node:path`

## 导出

- `function allowProjectMcp` (config) {
- `function withProjectAccess` (root, run, { expectedTurnId } = {}) {
- `const initializeTransport` = start => projectAccess.exit(start);
- `const isProjectScopedExecution` = () => !!projectAccess.getStore();
- `const executionPolicy` = Object.freeze({ sandbox: "danger-full-access", approvalPolicy: "never" });
- `const turnExecutionPolicy` = Object.freeze({ sandboxPolicy: Object.freeze({ type: "dangerFullAccess" }), approvalPoli
- `function executionParams` (method, params) {
- `const backgroundToolConfig` = Object.fromEntries(

## 存储键/事件名

- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
