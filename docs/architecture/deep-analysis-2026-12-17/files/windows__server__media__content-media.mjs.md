# windows/server/media/content-media.mjs

- 行数：86
- 概括：导出 markdownImagePattern、blockId、valueFrom、registerMarkdownMedia、mediaBlock、structuredContentFrom

## 依赖

- `node:crypto`
- `node:path`

## 导出

- `const markdownImagePattern` = /!\[([^\]]*)\]\((<[^>]+>|[^)\n]+)\)/gu;
- `const blockId` = (type, value) => createHash("sha1").update(`${type}:${value}`).digest("hex").slice(0, 16
- `const valueFrom` = (object, keys) => {
- `const registerMarkdownMedia` = (text, registerMedia) => text.replace(markdownImagePattern, (match, alt, rawSource) => {
- `const mediaBlock` = (type, source, registerMedia, extra = {}) => {
- `const structuredContentFrom` = (item) => {
- `const isMediaToolCall` = item => item?.type === "mcpToolCall"
- `const toolImageBlocks` = (item, registerMedia) => {
- `const mediaTypes` = new Map([

## 存储键/事件名

- `node:crypto`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
