# ui-feishu/shared/features/conversations/state/executionOrder.ts

- 行数：20
- 概括：导出 terminalExecution、executionOrder、newerExecution、withStreamingStatus

## 依赖

- `../../../../../windows/server/execution/protocol.mjs`
- `../../execution/model/types`

## 导出

- `const terminalExecution` = (status?: ExecutionEvidence) => Boolean(status && !status.active
- `const executionOrder` = (candidate: ExecutionEvidence, baseline: ExecutionEvidence): number | null => {
- `const newerExecution` = (candidate: ExecutionEvidence, baseline: ExecutionEvidence) => (executionOrder(candidate
- `const withStreamingStatus` = (status: ExecutionStatus, live?: ExecutionStatus) =>

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
