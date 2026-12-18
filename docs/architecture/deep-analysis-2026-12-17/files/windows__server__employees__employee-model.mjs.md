# windows/server/employees/employee-model.mjs

- 行数：43
- 概括：导出 nativeThreadId、routeForEmployee、employeeSelection、employeeContext

## 依赖

- `../conversations/rollout-summary.mjs`
- `../models/model-provider-config.mjs`
- `../models/provider-sessions.mjs`

## 导出

- `const nativeThreadId` = employee => employee.runtimeThreadIds?.at(-1) || employee.mainThreadId;
- `const routeForEmployee` = profile => ({
- `function employeeSelection` (saved, records, readHistory) {
- `function employeeContext` (saved, runtime, selection) {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
