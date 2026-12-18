# ui-feishu/shared/shared/state/localCache.ts

- 行数：85
- 概括：导出 readLocalCache、writeLocalCache、createCachedResource

## 依赖

- `./storage`

## 导出

- `const readLocalCache` = <T>(key: string, valid: (value: unknown) => value is T): T | null => {
- `const writeLocalCache` = <T>(key: string, value: T) => {
- `const createCachedResource` = <T>(

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
