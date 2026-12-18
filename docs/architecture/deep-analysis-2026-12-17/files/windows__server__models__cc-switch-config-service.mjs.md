# windows/server/models/cc-switch-config-service.mjs

- 行数：183
- 概括：导出 createCcSwitchConfigService

## 依赖

- `./reasoning-efforts.mjs`
- `./shared-config-database.mjs`
- `@iarna/toml`
- `node:crypto`
- `node:os`
- `node:path`
- `node:url`

## 导出

- `const createCcSwitchConfigService` = ({ database = path.join(os.homedir(), '.cc-switch', 'cc-switch.db'), run, cacheMs = 15_0

## 存储键/事件名

- `node:crypto`
- `node:os`
- `node:path`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
