# windows/server/conversations/native-resume.mjs

- 行数：125
- 概括：导出 threadNotLoaded、unloadIdleThread、missingPersistedThread、isSameProjectRoot、createNativeResume

## 依赖

- `../execution/protocol.mjs`
- `./conversation-prompt.mjs`
- `node:fs/promises`
- `node:path`

## 导出

- `const threadNotLoaded` = (error) => /thread not loaded/i.test(String(error?.message || ""));
- `function unloadIdleThread` (client, threadId) {
- `const missingPersistedThread` = (error) => /thread not loaded|no rollout found|session not found|rollout path missing/i.
- `const isSameProjectRoot` = (left, right) => {
- `function createNativeResume` ({

## 存储键/事件名

- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
