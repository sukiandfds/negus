# windows/server/project-directory/routes.mjs

- 行数：39
- 概括：导出 readPins、createEmployeeProjectDirectoryRoutes

## 依赖

- `../http/request-utils.mjs`
- `../persistence/json-file.mjs`
- `node:path`

## 导出

- `const readPins` = root => readJsonFile(pinFile(root), { revision: 0, times: {} });
- `const createEmployeeProjectDirectoryRoutes` = ({ directory, projectRoot }) => {

## 接口路径

- `/api/project-directory`
- `/api/project-directory/pin`

## 存储键/事件名

- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
