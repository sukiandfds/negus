# ui-feishu/shared/features/conversations/state/historyMerge.ts

- 行数：75
- 概括：导出 historyReadIsStale、compareMessageTime、orderMessageList、mergeMessageList、mergeHistory

## 依赖

- `../../../../../windows/server/conversations/message-identity.mjs`

## 导出

- `const historyReadIsStale` = (current: number, requested: number) => current > requested;
- `const compareMessageTime` = (left: HistoryMessage, right: HistoryMessage) => {
- `const orderMessageList` = <T extends HistoryMessage>(messages: T[]) => [...messages].sort(compareMessageTime);
- `const mergeMessageList` = <T extends HistoryMessage>(baseMessages: T[], incoming: T[] | T) => {
- `const mergeHistory` = <T extends HistoryMessage>(current: T[], incoming: T[], hasMore = false): T[] => {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
