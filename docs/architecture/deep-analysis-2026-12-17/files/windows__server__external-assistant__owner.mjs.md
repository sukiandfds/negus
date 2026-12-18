# windows/server/external-assistant/owner.mjs

- 行数：55
- 概括：导出 ownerSessions

## 依赖

- `../persistence/json-file.mjs`
- `node:child_process`
- `node:crypto`
- `node:path`
- `node:util`

## 导出

- `function ownerSessions` (root,{ request=fetch, confirmBinding=approveBinding, configured=process.env.NEGUS_OWNER_A

## 接口路径

- `/api/auth/`

## 环境变量

- `NEGUS_AUTH_ORIGIN`
- `NEGUS_OWNER_ACCOUNT_ID`

## 存储键/事件名

- `node:crypto`
- `node:path`
- `node:util`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
