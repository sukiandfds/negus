# ui-feishu/shared/shared/state/storage.ts

- 行数：43
- 概括：导出 readStorage、readValidStorage、writeStorage

## 导出

- `const readStorage` = <T>(key: string, area: StorageArea = "local"): T | null => {
- `const readValidStorage` = <T>(
- `const writeStorage` = <T>(key: string, value: T, area: StorageArea = "local"): boolean => {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
