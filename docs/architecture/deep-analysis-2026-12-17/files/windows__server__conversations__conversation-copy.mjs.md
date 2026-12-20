# windows/server/conversations/conversation-copy.mjs

- 行数：74
- 概括：Convert a read-only transcript to native history. The same destination is used for a room, an employee, and a desktop thread; no source runtime is resumed.

## 文件说明

Convert a read-only transcript to native history. The same destination is used for a room, an employee, and a desktop thread; no source runtime is resumed.

## 依赖

- `./rollout-file.mjs`
- `node:crypto`
- `node:fs/promises`
- `node:os`
- `node:path`

## 导出

- `function withCopyHistory` (session, cwd, create) {
- `function messageBlocks` ({ id,text,blocks,attachments = [] }) {
- `function roomTranscript` (room) {

## 存储键/事件名

- `node:crypto`
- `node:os`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
