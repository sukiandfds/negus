# windows/server/group-chat/group-message-selector.mjs

- 行数：159
- 概括：导出 GROUP_SELECTOR_MODEL、GROUP_SELECTOR_EFFORT、GROUP_SELECTOR_CONTEXT_LIMIT、GROUP_SELECTOR_MAX_OUTPUT_TOKENS、buildGroupSelectionContext、groupSelectionPrompt

## 依赖

- `../tasks/model-policy.mjs`

## 导出

- `const GROUP_SELECTOR_MODEL` = 'deepseek-flash';
- `const GROUP_SELECTOR_EFFORT` = 'low';
- `const GROUP_SELECTOR_CONTEXT_LIMIT` = 8;
- `const GROUP_SELECTOR_MAX_OUTPUT_TOKENS` = 2048;
- `function buildGroupSelectionContext` ({
- `function groupSelectionPrompt` ({ text = '', members = [], context = {} } = {}) {
- `function parseGroupAgentSelection` (text, members = []) {
- `function createGroupMessageSelector` ({

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
