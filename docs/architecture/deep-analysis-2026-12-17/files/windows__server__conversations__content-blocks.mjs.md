# windows/server/conversations/content-blocks.mjs

- 行数：327
- 概括：导出 textFromItem、generatedFilesFromText、blocksFromContent、messageFromItem、previewText、messagePreview

## 依赖

- `./content-preview.mjs`
- `./message-identity.mjs`
- `./user-attachment-envelope.mjs`
- `node:path`

## 导出

- `const textFromItem` = (item) => item?.type === "agentMessage"
- `const generatedFilesFromText` = (value, registerMedia) => {
- `const blocksFromContent` = (value, registerMedia, depth = 0) => {
- `const messageFromItem` = (item, registerMedia) => {
- `const previewText` = (value, limit = 180) => cleanText(value).replace(/\s+/g, " ").slice(0, limit);
- `const messagePreview` = message => {
- `const dedupeAssistantMediaMessages` = (messages, seen = new Set()) => (Array.isArray(messages) ? messages : [])
- `const messageFromThreadItem` = (item, registerMedia) => {

## 内部/顶层函数

- `filterDirectives`

## 存储键/事件名

- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
