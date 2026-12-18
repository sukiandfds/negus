# windows/server/chat-plugin-attachments.mjs

- 行数：70
- 概括：导出 chatPluginAttachment、createChatPluginAttachments

## 依赖

- `./execution/execution-policy.mjs`
- `./media/attachment-limits.mjs`
- `node:crypto`
- `node:fs/promises`

## 导出

- `const chatPluginAttachment` = (file, actor) => isProjectScopedExecution() ? null : current?.grant(file, actor);
- `function createChatPluginAttachments` (media) {

## 存储键/事件名

- `node:crypto`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
