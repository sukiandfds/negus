# windows/server/models/current-api-configuration.mjs

- 行数：18
- 概括：导出 readCurrentApiConfiguration

## 依赖

- `@iarna/toml`
- `node:fs/promises`
- `node:os`
- `node:path`

## 导出

- `const readCurrentApiConfiguration` = async (home = process.env.CODEX_HOME || path.join(os.homedir(), ".codex")) => {

## 环境变量

- `CODEX_HOME`

## 存储键/事件名

- `node:os`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
