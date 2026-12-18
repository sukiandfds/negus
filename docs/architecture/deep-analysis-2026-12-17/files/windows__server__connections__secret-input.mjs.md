# windows/server/connections/secret-input.mjs

- 行数：39
- 概括：导出 validGoogleClient、secureInputRoute

## 依赖

- `../http/request-utils.mjs`
- `./secret-requests.mjs`
- `node:child_process`
- `node:fs/promises`
- `node:url`

## 导出

- `function validGoogleClient` (w) {
- `const secureInputRoute` =async(req,res,url)=>{

## 接口路径

- `/api/connections/secret-input`

## 环境变量

- `NEGUS_GOOGLE_PROJECT_ID`
- `NEGUS_GOOGLE_REDIRECT_URI`

## 存储键/事件名

- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
