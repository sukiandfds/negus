# windows/server/image-generation/routes.mjs

- 行数：52
- 概括：导出 createImageSettingsRoutes

## 依赖

- `../http/request-utils.mjs`
- `./happyevering-client.mjs`
- `./image-settings.mjs`
- `node:path`

## 导出

- `const createImageSettingsRoutes` = ({ projectRoot, store = createImageSettingsStore(path.join(projectRoot, "runtime/image-s

## 接口路径

- `/api/settings/image-generation`

## 环境变量

- `LYNN_IMAGE_TIMEOUT_MS`
- `NEGUS_IMAGE_TIMEOUT_MS`

## 存储键/事件名

- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
