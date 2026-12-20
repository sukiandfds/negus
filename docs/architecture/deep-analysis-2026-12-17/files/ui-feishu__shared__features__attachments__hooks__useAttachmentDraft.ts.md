# ui-feishu/shared/features/attachments/hooks/useAttachmentDraft.ts

- 行数：205
- 概括：导出 canIncludeOriginal、useAttachmentDraft

## 依赖

- `../../../../../windows/server/media/attachment-limits.mjs`
- `../../../../../windows/server/media/draft-attachments.mjs`
- `../../../shared/api/http`
- `../../../shared/model/media`
- `../data/attachmentApi`
- `../data/imageUpload`
- `../data/sentImagePreviews`
- `react`

## 导出

- `const canIncludeOriginal` = (item: DraftAttachment) => Boolean(item.previewUrl) && item.file instanceof File;
- `function useAttachmentDraft` () {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
