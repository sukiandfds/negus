# 目录：windows/server/tasks/

- 子树文件数：18（直接子文件 18）

## 直接文件

- [assistant-work.mjs](windows__server__tasks__assistant-work.mjs.md)（74 行）：导出 assistantRequestId、prepareAssistantTask、assistantTaskOperations、deliverAssistantResult
- [background-service.mjs](windows__server__tasks__background-service.mjs.md)（149 行）：导出 createBackgroundTaskService
- [employee-task-access.mjs](windows__server__tasks__employee-task-access.mjs.md)（26 行）：导出 createEmployeeTaskAccess
- [employee-task-extension.mjs](windows__server__tasks__employee-task-extension.mjs.md)（521 行）：导出 extendEmployeeTasks
- [model-policy.mjs](windows__server__tasks__model-policy.mjs.md)（248 行）：导出 TASK_ROUTING_CONFIG_FILE、loadTaskRoutingPolicy、modelDefaultsFromRoute、selectTaskRoute、requestedBackgroundRoute、employeeTaskRoute
- [model-routing.default.json](windows__server__tasks__model-routing.default.json.md)（10 行）：JSON，字段：version、channels
- [native-task-runtime.mjs](windows__server__tasks__native-task-runtime.mjs.md)（329 行）：导出 createNativeTaskRuntime
- [task-attribution.mjs](windows__server__tasks__task-attribution.mjs.md)（129 行）：导出 readAttributedSession、createTaskAttribution
- [task-delivery.mjs](windows__server__tasks__task-delivery.mjs.md)（81 行）：导出 createResultDelivery
- [task-followup.mjs](windows__server__tasks__task-followup.mjs.md)（33 行）：导出 followupTask
- [task-kernel.mjs](windows__server__tasks__task-kernel.mjs.md)（542 行）：导出 pendingFollowup、createTaskKernel
- [task-recovery.mjs](windows__server__tasks__task-recovery.mjs.md)（53 行）：导出 maxReconciliationFailures、pendingDelivery、hasRecoveryEvidence、reconcileState、recoverTasks
- [task-release-result.mjs](windows__server__tasks__task-release-result.mjs.md)（12 行）：导出 releaseResult
- [task-routes.mjs](windows__server__tasks__task-routes.mjs.md)（86 行）：导出 tasksWithDelivery、sourceTaskRows、runTaskAction、createTaskRoutes
- [task-startup.mjs](windows__server__tasks__task-startup.mjs.md)（17 行）：导出 taskStartupReceipt
- [task-thread.mjs](windows__server__tasks__task-thread.mjs.md)（47 行）：导出 handoffConversationId、bindTaskThread、registerTaskThread、taskThreadOptions、taskConversationOptions
- [task-tools.mjs](windows__server__tasks__task-tools.mjs.md)（53 行）：Bind a real task source to the shared MCP transport.
- [task-tree.mjs](windows__server__tasks__task-tree.mjs.md)（27 行）：Preserve ledger order for siblings, even when a result links two branches.
