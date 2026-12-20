# windows/server/conversations/conversation-version-store.mjs

- 行数：183
- 概括：导出 conversationSourceRevision、createConversationVersionStore

## 依赖

- `../persistence/json-file.mjs`
- `node:crypto`

## 导出

- `const conversationSourceRevision` = (stat) => hash([stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs]);
- `const createConversationVersionStore` = ({ stateFile = "" } = {}) => {

## 存储键/事件名

- `node:crypto`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
