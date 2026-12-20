# windows/server/group-chat/message-history.mjs

- 行数：69
- 概括：导出 safeSequence、createMessageHistory

## 依赖

- `../conversations/message-identity.mjs`

## 导出

- `const safeSequence` = (value) => Number.isSafeInteger(value) && value >= 0 ? value : 0;
- `function createMessageHistory` (messages) {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
