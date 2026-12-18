# windows/server/conversations/codex-thread-history.mjs

- 行数：147
- 概括：导出 messagesFromTurns、readRecentThreadPage

## 依赖

- `./content-blocks.mjs`
- `./message-identity.mjs`

## 导出

- `const messagesFromTurns` = (turns, registerMedia) => (Array.isArray(turns) ? turns : [])
- `const readRecentThreadPage` = async ({ client, threadId, limit, cursor, registerMedia }) => {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
