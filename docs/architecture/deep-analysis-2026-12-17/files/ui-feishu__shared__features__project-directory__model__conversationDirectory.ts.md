# ui-feishu/shared/features/project-directory/model/conversationDirectory.ts

- 行数：179
- 概括：导出 uniqueConversations、snapshotStatusByThread、mergeDirectoryProjects、buildConversationDirectory

## 依赖

- `../../../../../windows/server/project-directory/conversation-order.mjs`
- `../../conversations/model/taskNotice`
- `../../conversations/model/types`
- `../../conversations/state/conversationStore`
- `../../execution/hooks/useCodexExecution`
- `./presentation`
- `./types`
- `./workspaceTypes`

## 导出

- `const uniqueConversations` = (items: Conversation[]) => [...new Map(items.map(item => [conversationKey(item), item]))
- `const snapshotStatusByThread` = (store: Pick<ConversationStore, 'committed' | 'live' | 'get'>,
- `const mergeDirectoryProjects` = (previous: DirectoryState['projects'], next: DirectoryState['projects']) => {
- `function buildConversationDirectory` (directory: DirectoryState, sessions: ConversationState['sessions'], archived: boolean, ca

## 内部/顶层函数

- `previewFor`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
