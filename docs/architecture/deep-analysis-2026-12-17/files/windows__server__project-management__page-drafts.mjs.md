# windows/server/project-management/page-drafts.mjs

- 行数：86
- 概括：导出 readProjectPageDrafts、readProjectPageDraft、createProjectPageDraft

## 依赖

- `../persistence/json-file.mjs`
- `node:crypto`
- `node:path`

## 导出

- `const readProjectPageDrafts` = async ({ projectRoot }) => (await readPageDraftState(projectRoot))
- `const readProjectPageDraft` = async ({ projectRoot, draftId }) => {
- `const createProjectPageDraft` = async ({ projectRoot, request, location, title, creatorName = "我" }) => {

## 存储键/事件名

- `node:crypto`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
