# windows/server/desktop/desktop-automations.mjs

- 行数：111
- 概括：导出 readDesktopAutomations、scopeDesktopAutomations、createDesktopAutomationReader

## 依赖

- `@iarna/toml`
- `node:fs/promises`
- `node:os`
- `node:path`

## 导出

- `function readDesktopAutomations` (options = {}) {
- `function scopeDesktopAutomations` (snapshot, threadIds, threadId) {
- `function createDesktopAutomationReader` (options) {

## 内部/顶层函数

- `desktopHome`
- `existsInside`
- `schedulerDatabase`

## 存储键/事件名

- `node:os`
- `node:path`
- `node:sqlite`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
