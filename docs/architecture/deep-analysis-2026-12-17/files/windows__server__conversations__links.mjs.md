# windows/server/conversations/links.mjs

- 行数：15
- 概括：导出 chatUrl、taskChatUrl、groupUrl

## 导出

- `function chatUrl` ({ threadId, agentId, conversationId }) {
- `const taskChatUrl` = task => chatUrl({
- `const groupUrl` = roomId => '/?' + new URLSearchParams({ view: 'group', roomId });

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
