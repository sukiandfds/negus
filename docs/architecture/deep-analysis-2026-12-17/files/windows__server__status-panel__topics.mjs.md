# windows/server/status-panel/topics.mjs

- 行数：124
- 概括：导出 readStoredTopics、readTopics、topicWriter、updateTopicFromEvent

## 依赖

- `../persistence/json-file.mjs`
- `../settings/profile-service.mjs`
- `./topic-projection.mjs`
- `node:crypto`
- `node:fs/promises`
- `node:path`

## 导出

- `function readStoredTopics` (root,id){return readJsonFile(index(root,id),[]);}
- `function readTopics` (root,id,now){return projectTopics(await readStoredTopics(root,id),now);}
- `function topicWriter` (root,onChange){
- `function updateTopicFromEvent` (topics, id, method, params) {

## 存储键/事件名

- `node:crypto`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
