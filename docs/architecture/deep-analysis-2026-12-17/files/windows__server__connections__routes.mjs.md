# windows/server/connections/routes.mjs

- 行数：40
- 概括：导出 createConnectionRoutes

## 依赖

- `../../../scripts/negus-service-common.mjs`
- `../http/request-utils.mjs`
- `./cloudflare.mjs`
- `node:crypto`
- `node:path`

## 导出

- `const createConnectionRoutes` = ({ connection = createCloudflareConnection(), getHostname = async () => (await readJson(

## 接口路径

- `/api/connections/cloudflare`

## 存储键/事件名

- `node:crypto`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
