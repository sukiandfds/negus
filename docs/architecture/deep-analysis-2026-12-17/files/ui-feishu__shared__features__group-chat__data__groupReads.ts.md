# ui-feishu/shared/features/group-chat/data/groupReads.ts

- 行数：104
- 概括：导出 applyGroupEvent、createGroupReads、mergeGroupPage

## 依赖

- `../../conversations/state/historyMerge.ts`
- `../model/types`
- `./groupApi`
- `./groupMessageState`

## 导出

- `function applyGroupEvent` (current: GroupSnapshot, event: GroupEvent, reviewing = false): GroupSnapshot {
- `function createGroupReads` (roomId: string) {
- `function mergeGroupPage` (current: GroupSnapshot, page: GroupMessagePage, replace: boolean, pending: Map<string, Gr

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
