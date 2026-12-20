# 目录：windows/server/execution/

- 子树文件数：10（直接子文件 10）

## 直接文件

- [activity.mjs](windows__server__execution__activity.mjs.md)（61 行）：导出 detailFromItem、stateFromItem、activityFromItem
- [app-server-client.mjs](windows__server__execution__app-server-client.mjs.md)（347 行）：导出 resumeWithContinuity、createProtocolLineReader、createAppServerClient
- [codex-launch.mjs](windows__server__execution__codex-launch.mjs.md)（163 行）：导出 providerSettings、streamRetryArguments、modelProviderNoProxyHosts、resolveCodexCommand、buildAppServerEnvironment
- [early-events.mjs](windows__server__execution__early-events.mjs.md)（58 行）：导出 turnIdFromMessage、clearEarlyEvents、bufferEarlyEvent、replayEarlyEvents
- [execution-policy.mjs](windows__server__execution__execution-policy.mjs.md)（53 行）：导出 allowProjectMcp、withProjectAccess、initializeTransport、isProjectScopedExecution、executionPolicy、turnExecutionPolicy
- [execution-tracker.mjs](windows__server__execution__execution-tracker.mjs.md)（476 行）：导出 createExecutionTracker
- [native-codex.mjs](windows__server__execution__native-codex.mjs.md)（54 行）：导出 nativeCodexRoutes
- [native-pages.mjs](windows__server__execution__native-pages.mjs.md)（14 行）：导出 nativePages
- [protocol.mjs](windows__server__execution__protocol.mjs.md)（66 行）：App-server and multi-agent execution streams use the same terminal phases. Keep this contract in one place so a new terminal state cannot leave one surface poll
- [state.mjs](windows__server__execution__state.mjs.md)（139 行）：导出 itemKey、completedNotices、createExecutionState、canContinue
