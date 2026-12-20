# windows/server/tasks/task-recovery.mjs

- 行数：53
- 概括：导出 maxReconciliationFailures、pendingDelivery、hasRecoveryEvidence、reconcileState、recoverTasks

## 依赖

- `../execution/protocol.mjs`

## 导出

- `const maxReconciliationFailures` = 3;
- `const pendingDelivery` = taskId => ({ id: `result:${taskId}`, taskId, state: 'pending', attempts: 0 });
- `const hasRecoveryEvidence` = task => Boolean(task.runtime?.threadId && task.runtime?.turnId);
- `const reconcileState` = task => {
- `function recoverTasks` (data, currentTime, recoverDelivery) {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
