# windows/server/external-assistant/file-tools.mjs

- 行数：165
- 概括：导出 attachmentInput、prepareUpload、readLinkedFileChunk、fileAccess、registerFileTools、messageFiles

## 依赖

- `../media/attachment-limits.mjs`
- `../media/draft-attachments.mjs`
- `../media/heartbeat-text.mjs`
- `./access.mjs`
- `node:crypto`
- `node:fs`
- `node:fs/promises`
- `node:path`
- `zod`

## 导出

- `const attachmentInput` = z.strictObject({
- `function prepareUpload` ({name,mimeType,base64},media,protectedValues,workError) {
- `function readLinkedFileChunk` (file, root, {offset,size}, protectedValues, workError) {
- `function fileAccess` (deps, records, protectedValues=[]) {
- `function registerFileTools` ({ deps, register, id, media, protectedValues, workError }) {
- `function messageFiles` (row) {
- `function registerMessageExports` ({deps,register,id,getMessage,workError}) {

## 内部/顶层函数

- `projectUpload`

## 存储键/事件名

- `node:crypto`
- `node:fs`
- `node:path`

## 注册的 MCP 工具

- `attachment_draft_edit`
- `file_read`
- `file_upload`
- `message_copy`
- `message_file_get`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
