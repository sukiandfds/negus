# windows/server/http/access-control.mjs

- 行数：45
- 概括：导出 authorized、rememberAuthorizedDevice

## 依赖

- `node:crypto`

## 导出

- `const authorized` = (request, token) => sameSecret(queryToken(request), token)
- `const rememberAuthorizedDevice` = (request, response, url, token) => {

## 存储键/事件名

- `node:crypto`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
