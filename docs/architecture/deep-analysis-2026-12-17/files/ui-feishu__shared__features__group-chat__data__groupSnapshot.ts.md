# ui-feishu/shared/features/group-chat/data/groupSnapshot.ts

- 行数：90
- 概括：导出 restoreActiveGroupWorks、unfinishedGroupWorks、reconcileGroupSnapshot、readGroupSnapshot、restoreGroupPreview、restoreGroupHistory

## 依赖

- `../../../shared/state/storage`
- `../../conversations/data/conversationSnapshot`
- `../../conversations/state/historyMerge.ts`
- `../model/types`
- `./groupMessageState`

## 导出

- `const restoreActiveGroupWorks` = (snapshot: GroupSnapshot): GroupSnapshot => ({
- `const unfinishedGroupWorks` = (works: GroupSnapshot["activeWorks"], messages: GroupMessage[]) => {
- `const reconcileGroupSnapshot` = (
- `const readGroupSnapshot` = (roomId = ""): GroupSnapshot | null => {
- `const restoreGroupPreview` = (roomId: string) => readCachedRecord<GroupSnapshot>(["group", roomId]);
- `const restoreGroupHistory` = (roomId: string) => readCachedRecord<GroupSnapshot>(["group-history", roomId]);
- `function writeGroupSnapshot` (snapshot: GroupSnapshot, full = true) {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
