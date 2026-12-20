# 目录：windows/server/media/

- 子树文件数：8（直接子文件 8）

## 直接文件

- [attachment-content-service.mjs](windows__server__media__attachment-content-service.mjs.md)（99 行）：导出 createAttachmentContentService
- [attachment-limits.mjs](windows__server__media__attachment-limits.mjs.md)（4 行）：导出 maxUploadBytes、maxFiles、maxMcpBytes
- [content-media.mjs](windows__server__media__content-media.mjs.md)（86 行）：导出 markdownImagePattern、blockId、valueFrom、registerMarkdownMedia、mediaBlock、structuredContentFrom
- [cos-attachments.mjs](windows__server__media__cos-attachments.mjs.md)（87 行）：导出 loadCosAttachments、createCosAttachments、resolveIncoming
- [draft-attachments.mjs](windows__server__media__draft-attachments.mjs.md)（8 行）：Drafts belong to the caller until Send. Dropping an item changes only that draft; an already uploaded file may be used by another message or draft.
- [heartbeat-text.mjs](windows__server__media__heartbeat-text.mjs.md)（84 行）：导出 QUIET_HEARTBEAT_TEXT、parseHeartbeatUser、heartbeatAssistantText、presentConversationMessage
- [media-service.mjs](windows__server__media__media-service.mjs.md)（318 行）：导出 createMediaService
- [routes.mjs](windows__server__media__routes.mjs.md)（34 行）：导出 createMediaRoutes
