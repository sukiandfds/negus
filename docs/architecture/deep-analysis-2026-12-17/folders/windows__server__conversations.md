# 目录：windows/server/conversations/

- 子树文件数：42（直接子文件 36）

## 直接文件

- [app-server-conversation-store.mjs](windows__server__conversations__app-server-conversation-store.mjs.md)（347 行）：导出 createAppServerConversationStore
- [attachment-input.mjs](windows__server__conversations__attachment-input.mjs.md)（34 行）：导出 inputFromAttachments
- [capability-index.mjs](windows__server__conversations__capability-index.mjs.md)（48 行）：导出 generateCapabilityIndex、installCapabilityIndex、capabilityIndex
- [codex-thread-history.mjs](windows__server__conversations__codex-thread-history.mjs.md)（147 行）：导出 messagesFromTurns、readRecentThreadPage
- [content-blocks.mjs](windows__server__conversations__content-blocks.mjs.md)（327 行）：导出 textFromItem、generatedFilesFromText、blocksFromContent、messageFromItem、previewText、messagePreview
- [content-preview.mjs](windows__server__conversations__content-preview.mjs.md)（41 行）：A summary is display text only. Keep original Markdown and attachment IDs for sending.
- [conversation-context.mjs](windows__server__conversations__conversation-context.mjs.md)（144 行）：Keep mutable information at the end of the native transcript. Commit its revision only after Codex accepts the turn; a failed submission must be able to retry.
- [conversation-copy.mjs](windows__server__conversations__conversation-copy.mjs.md)（74 行）：Convert a read-only transcript to native history. The same destination is used for a room, an employee, and a desktop thread; no source runtime is resumed.
- [conversation-file.mjs](windows__server__conversations__conversation-file.mjs.md)（30 行）：导出 resolveConversationFile
- [conversation-input.mjs](windows__server__conversations__conversation-input.mjs.md)（116 行）：导出 submissionIdFor、assertTurnReady、submitThreadInput、deliverInput、submitWithReceipt、publishSubmitted
- [conversation-prompt.mjs](windows__server__conversations__conversation-prompt.mjs.md)（14 行）：导出 workerInstructions、conversationPrompt、modelContext、employeeContext
- [conversation-provider-handoff.mjs](windows__server__conversations__conversation-provider-handoff.mjs.md)（184 行）：导出 startDirectHandoff、readDirectHistory、startDirectTurn、transferConversationThread
- [conversation-service.mjs](windows__server__conversations__conversation-service.mjs.md)（236 行）：导出 mergeSupplementalMessages、createConversationService
- [conversation-summary-service.mjs](windows__server__conversations__conversation-summary-service.mjs.md)（126 行）：导出 visibleConversationMessages、renderTranscript、createSummaryGenerator、createConversationSummaryService
- [conversation-title.mjs](windows__server__conversations__conversation-title.mjs.md)（4 行）：导出 shortConversationTitle
- [conversation-version-store.mjs](windows__server__conversations__conversation-version-store.mjs.md)（183 行）：导出 conversationSourceRevision、createConversationVersionStore
- [jsonl-conversation-store.mjs](windows__server__conversations__jsonl-conversation-store.mjs.md)（342 行）：导出 paginateRolloutSession、createJsonlConversationStore
- [links.mjs](windows__server__conversations__links.mjs.md)（15 行）：导出 chatUrl、taskChatUrl、groupUrl
- [local-thread-index.mjs](windows__server__conversations__local-thread-index.mjs.md)（28 行）：导出 readLocalThreadIndex
- [message-identity.mjs](windows__server__conversations__message-identity.mjs.md)（65 行）：Compare messages inside one conversation/room. Text and turn ID alone are never identities.
- [native-history.mjs](windows__server__conversations__native-history.mjs.md)（278 行）：导出 createNativeHistory
- [native-resume.mjs](windows__server__conversations__native-resume.mjs.md)（125 行）：导出 threadNotLoaded、unloadIdleThread、missingPersistedThread、isSameProjectRoot、createNativeResume
- [native-run-monitor.mjs](windows__server__conversations__native-run-monitor.mjs.md)（118 行）：导出 monitorNativeRuns
- [native-subagent-source.mjs](windows__server__conversations__native-subagent-source.mjs.md)（52 行）：导出 createNativeSubagentResolver
- [provider-conversation-store.mjs](windows__server__conversations__provider-conversation-store.mjs.md)（360 行）：导出 createProviderConversationStore
- [provider-history.mjs](windows__server__conversations__provider-history.mjs.md)（324 行）：导出 createProviderHistory
- [provider-messaging.mjs](windows__server__conversations__provider-messaging.mjs.md)（143 行）：导出 createProviderMessaging
- [provider-models.mjs](windows__server__conversations__provider-models.mjs.md)（227 行）：导出 createProviderModels
- [rollout-file.mjs](windows__server__conversations__rollout-file.mjs.md)（96 行）：导出 orderedRolloutFiles、latestRolloutFile、openRollout、readRolloutHead
- [rollout-list-index.mjs](windows__server__conversations__rollout-list-index.mjs.md)（48 行）：导出 createRolloutListIndex
- [rollout-messages.mjs](windows__server__conversations__rollout-messages.mjs.md)（175 行）：导出 createSessionState、processLine
- [rollout-summary.mjs](windows__server__conversations__rollout-summary.mjs.md)（137 行）：导出 latestAssistantReplyAtFromRollout
- [submission-model-settings.mjs](windows__server__conversations__submission-model-settings.mjs.md)（38 行）：导出 readSubmissionModelSettings、updateConversationModel、applySubmissionModel
- [submission-recovery.mjs](windows__server__conversations__submission-recovery.mjs.md)（64 行）：导出 lookupSubmission、verifySteer、submissionReceipt、recoverSubmission
- [submission-store.mjs](windows__server__conversations__submission-store.mjs.md)（126 行）：导出 createSubmissionStore
- [user-attachment-envelope.mjs](windows__server__conversations__user-attachment-envelope.mjs.md)（22 行）：导出 cleanUserAttachmentEnvelope、cleanStoredUserAttachments

## 子目录

- `routes/`（6 文件）：见 [folders/windows__server__conversations__routes.md](windows__server__conversations__routes.md)
