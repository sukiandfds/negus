# windows/server/media/draft-attachments.mjs

- 行数：8
- 概括：Drafts belong to the caller until Send. Dropping an item changes only that draft; an already uploaded file may be used by another message or draft.

## 文件说明

Drafts belong to the caller until Send. Dropping an item changes only that draft; an already uploaded file may be used by another message or draft.

## 导出

- `function selectDraftAttachments` (items, { remove, includeOriginal = false, canUseOriginal }) {
- `const selectDraftImage` = (original, preview, includeOriginal) => includeOriginal ? original : preview;

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
