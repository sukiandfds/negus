# 目录：windows/server/group-chat/

- 子树文件数：18（直接子文件 18）

## 直接文件

- [agent-context.mjs](windows__server__group-chat__agent-context.mjs.md)（99 行）：导出 createAgentContext
- [coordination.mjs](windows__server__group-chat__coordination.mjs.md)（155 行）：导出 publicTaskFailure、createGroupCoordination
- [discussion-intake.mjs](windows__server__group-chat__discussion-intake.mjs.md)（116 行）：导出 createDiscussionIntake
- [discussion-prompt.mjs](windows__server__group-chat__discussion-prompt.mjs.md)（126 行）：导出 buildDiscussionPrompt、groupGuidance
- [employee-history.mjs](windows__server__group-chat__employee-history.mjs.md)（61 行）：导出 employeeGroupHistory
- [group-followup-recovery.mjs](windows__server__group-chat__group-followup-recovery.mjs.md)（55 行）：导出 startFollowupRecovery
- [group-message-selector.mjs](windows__server__group-chat__group-message-selector.mjs.md)（159 行）：导出 GROUP_SELECTOR_MODEL、GROUP_SELECTOR_EFFORT、GROUP_SELECTOR_CONTEXT_LIMIT、GROUP_SELECTOR_MAX_OUTPUT_TOKENS、buildGroupSelectionContext、groupSelectionPrompt
- [group-room-directory.mjs](windows__server__group-chat__group-room-directory.mjs.md)（31 行）：导出 createGroupRoomDirectory
- [group-room-store.mjs](windows__server__group-chat__group-room-store.mjs.md)（339 行）：导出 createGroupRoomStore
- [group-task-service.mjs](windows__server__group-chat__group-task-service.mjs.md)（411 行）：导出 createGroupTaskService
- [mentions.mjs](windows__server__group-chat__mentions.mjs.md)（17 行）：导出 mentionedAgentIds
- [message-history.mjs](windows__server__group-chat__message-history.mjs.md)（69 行）：导出 safeSequence、createMessageHistory
- [message-inbox.mjs](windows__server__group-chat__message-inbox.mjs.md)（58 行）：导出 createMessageInbox
- [message-routing.mjs](windows__server__group-chat__message-routing.mjs.md)（25 行）：No UI/runtime dependency: channels supply their existing mention parser and selector.
- [model-handoff.mjs](windows__server__group-chat__model-handoff.mjs.md)（51 行）：导出 migrateGroupAgentThread
- [rooms.mjs](windows__server__group-chat__rooms.mjs.md)（105 行）：导出 registerGroupRooms
- [routes.mjs](windows__server__group-chat__routes.mjs.md)（125 行）：导出 createGroupRoutes
- [sharing.mjs](windows__server__group-chat__sharing.mjs.md)（78 行）：导出 groupService、postGroupMessage、shareTargets、shareMessage、forwardMessages
