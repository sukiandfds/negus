# windows/server/external-assistant/access.mjs

- 行数：74
- 概括：导出 denied、localActor、actorName、localIdentity、externalAccess

## 依赖

- `../persistence/json-file.mjs`
- `node:crypto`
- `node:path`

## 导出

- `const denied` = () => Object.assign(Error('接入已失效或对象不可用'), { statusCode: 403 });
- `const localActor` = 'Codex-local';
- `const actorName` = actor => actor === 'owner' || actor === 'user' ? '我' : actor;
- `function localIdentity` (root) {
- `function externalAccess` (projectRoot) {

## 存储键/事件名

- `node:crypto`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
