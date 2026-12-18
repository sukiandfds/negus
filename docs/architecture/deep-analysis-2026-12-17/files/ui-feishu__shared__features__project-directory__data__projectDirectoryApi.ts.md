# ui-feishu/shared/features/project-directory/data/projectDirectoryApi.ts

- 行数：29
- 概括：导出 projectDirectoryResource、restoreDirectory、projectDirectoryApi

## 依赖

- `../../../shared/api/http`
- `../../../shared/state/localCache`
- `../model/types`
- `./conversationPins`

## 导出

- `const projectDirectoryResource` = createCachedResource(null, validProjects);
- `function restoreDirectory` (projects?: DirectoryProject[], pins?: Pins) {
- `const projectDirectoryApi` = {

## 接口路径

- `/api/project-directory`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
