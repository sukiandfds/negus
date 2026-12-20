# 目录：windows/server/external-assistant/

- 子树文件数：38（直接子文件 32）

## 直接文件

- [access.mjs](windows__server__external-assistant__access.mjs.md)（74 行）：导出 denied、localActor、actorName、localIdentity、externalAccess
- [approval-tools.mjs](windows__server__external-assistant__approval-tools.mjs.md)（158 行）：导出 versionFor、executeApproved、registerApprovals
- [approvals.mjs](windows__server__external-assistant__approvals.mjs.md)（85 行）：导出 approvalInbox
- [conversation-tools.mjs](windows__server__external-assistant__conversation-tools.mjs.md)（227 行）：导出 registerConversationTools
- [desktop-tools.mjs](windows__server__external-assistant__desktop-tools.mjs.md)（92 行）：导出 registerDesktopTools
- [file-tools.mjs](windows__server__external-assistant__file-tools.mjs.md)（165 行）：导出 attachmentInput、prepareUpload、readLinkedFileChunk、fileAccess、registerFileTools、messageFiles
- [handoff-tools.mjs](windows__server__external-assistant__handoff-tools.mjs.md)（41 行）：导出 registerHandoffTools
- [history-tools.mjs](windows__server__external-assistant__history-tools.mjs.md)（243 行）：导出 executeForward、registerHistoryTools
- [invoke.mjs](windows__server__external-assistant__invoke.mjs.md)（21 行）：导出 invoke
- [legacy-task-ledger.mjs](windows__server__external-assistant__legacy-task-ledger.mjs.md)（18 行）：导出 openLegacyTaskLedger
- [local.mjs](windows__server__external-assistant__local.mjs.md)（48 行）：导出 listenPrivateMcp、listenLocalMcp
- [mcp-http.mjs](windows__server__external-assistant__mcp-http.mjs.md)（21 行）：导出 dispatchMcpHttp
- [mcp-tool-groups.mjs](windows__server__external-assistant__mcp-tool-groups.mjs.md)（110 行）：导出 createToolGroups
- [messages.mjs](windows__server__external-assistant__messages.mjs.md)（265 行）：导出 creatorFor、authorFor、externalMessages
- [model-tools.mjs](windows__server__external-assistant__model-tools.mjs.md)（82 行）：导出 providerModel、registerModelTools
- [output-tools.mjs](windows__server__external-assistant__output-tools.mjs.md)（228 行）：导出 registerOutputTools、executeOutput
- [owner.mjs](windows__server__external-assistant__owner.mjs.md)（55 行）：导出 ownerSessions
- [project-data.mjs](windows__server__external-assistant__project-data.mjs.md)（89 行）：导出 projectThread、missingProjectThread、missingProjectEmployee、projectMismatchMessage、projectsFor、conversationBinding
- [project-events.mjs](windows__server__external-assistant__project-events.mjs.md)（55 行）：导出 projectEvents
- [project-tools.mjs](windows__server__external-assistant__project-tools.mjs.md)（84 行）：导出 registerProjectTools
- [public-source.mjs](windows__server__external-assistant__public-source.mjs.md)（45 行）：导出 publicSourceUrl、publicSource
- [receipts.mjs](windows__server__external-assistant__receipts.mjs.md)（45 行）：导出 writeReceipts
- [room-tools.mjs](windows__server__external-assistant__room-tools.mjs.md)（140 行）：导出 registerRoomTools
- [room-transfer.mjs](windows__server__external-assistant__room-transfer.mjs.md)（125 行）：导出 projectRoom、shareOrigin、transferTarget、transfer、executeRoomTransfer
- [routes.mjs](windows__server__external-assistant__routes.mjs.md)（111 行）：导出 externalRoutes
- [runtime-mcp.mjs](windows__server__external-assistant__runtime-mcp.mjs.md)（66 行）：导出 listenRuntimeMcp
- [submission-access.mjs](windows__server__external-assistant__submission-access.mjs.md)（39 行）：导出 canSend、submissionAccess
- [system-tools.mjs](windows__server__external-assistant__system-tools.mjs.md)（201 行）：导出 registerSystemTools
- [task-commands.mjs](windows__server__external-assistant__task-commands.mjs.md)（135 行）：导出 registerTaskCommands
- [task-queries.mjs](windows__server__external-assistant__task-queries.mjs.md)（77 行）：导出 registerTaskQueries
- [tools.mjs](windows__server__external-assistant__tools.mjs.md)（262 行）：导出 externalTools
- [workspace-tools.mjs](windows__server__external-assistant__workspace-tools.mjs.md)（129 行）：导出 registerWorkspaceTools

## 子目录

- `mcp-groups/`（6 文件）：见 [folders/windows__server__external-assistant__mcp-groups.md](windows__server__external-assistant__mcp-groups.md)
