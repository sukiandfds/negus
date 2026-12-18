# ui-feishu/shared/shared/api/conversationScope.ts

- 行数：31
- 概括：导出 conversationIdentity、currentConversationId、conversationQuery、withConversation、resolveConversationId

## 依赖

- `../../features/project-directory/data/projectDirectoryApi`

## 导出

- `const conversationIdentity` = (threadId: string) => {
- `const currentConversationId` = (threadId = new URLSearchParams(window.location.search).get("thread") || "") => {
- `const conversationQuery` = (conversationId = currentConversationId()) => {
- `const withConversation` = <T extends Record<string, unknown>>(body: T, conversationId = currentConversationId(type
- `const resolveConversationId` = async (threadId: string) => {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
