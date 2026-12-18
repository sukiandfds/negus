# windows/server/settings/profile-service.mjs

- 行数：186
- 概括：导出 PROFILE_LIMIT、profileForContext、listProfileCandidates、addProfileCandidate、approveProfileCandidate、rejectProfileCandidate

## 依赖

- `../persistence/json-file.mjs`
- `node:crypto`
- `node:fs/promises`
- `node:path`

## 导出

- `const PROFILE_LIMIT` = 12000;
- `function profileForContext` (source) {
- `const listProfileCandidates` = async (root, { status } = {}) => {
- `const addProfileCandidate` = (root, { rule, ref = "", anger = false, topicId = "", turnId = "" } = {}) =>
- `const approveProfileCandidate` = (root, id) => withLock(root, async () => {
- `const rejectProfileCandidate` = (root, id) => withLock(root, async () => {

## 存储键/事件名

- `node:crypto`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
