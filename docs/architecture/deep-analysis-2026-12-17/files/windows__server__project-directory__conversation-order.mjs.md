# windows/server/project-directory/conversation-order.mjs

- 行数：18
- 概括：导出 mainMessageTime、byLatest、conversationKey、pinKey、sortPinned

## 依赖

- `./directory-status.mjs`

## 导出

- `const mainMessageTime` = (entry, session) => latestTimestamp([
- `const byLatest` = (a, b) => {
- `const conversationKey` = (item) => item.roomId ? `group:${item.roomId}` : item.threadId || item.conversationId ||
- `const pinKey` = (item) => item.main && item.agentId ? `employee:${item.agentId}` : conversationKey(item)
- `const sortPinned` = (items, times) => [...items].sort((a, b) =>

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
