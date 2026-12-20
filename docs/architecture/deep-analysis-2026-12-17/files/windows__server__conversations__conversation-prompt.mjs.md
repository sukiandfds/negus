# windows/server/conversations/conversation-prompt.mjs

- 行数：14
- 概括：导出 workerInstructions、conversationPrompt、modelContext、employeeContext

## 依赖

- `../negus-system-prompt.mjs`
- `../negus-tool-prompt.mjs`
- `./capability-index.mjs`

## 导出

- `const workerInstructions` = "你是临时后台任务执行者，直接执行本任务中已授权的工作并完成必要验证，用户明确要求本人完成或禁止转派时，在本单直接处理。最终回复包含实际结果、证据和未完成项，由系统送回来源助手
- `function conversationPrompt` (role = "", context = "") {
- `const modelContext` = model => ({ "negus.model": { kind: "application",
- `const employeeContext` = value => ({ "negus.employee": { kind: "application",

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
