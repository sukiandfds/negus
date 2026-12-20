# windows/server/computer-control/computer-tools.mjs

- 行数：61
- 概括：导出 isScreenLocked、nativeCommand、registerComputerTools

## 依赖

- `./runtime.mjs`
- `node:child_process`
- `node:crypto`
- `node:fs/promises`
- `node:path`
- `node:util`
- `zod`

## 导出

- `const isScreenLocked` = output => /"CGSSessionScreenIsLocked"\s*=\s*Yes/.test(output);
- `const nativeCommand` = async args => {
- `function registerComputerTools` (registerCommon, run = nativeCommand) {

## 存储键/事件名

- `node:crypto`
- `node:path`
- `node:util`

## 注册的 MCP 工具

- `click`
- `open_url`
- `permissions`
- `press_key`
- `screenshot`
- `scroll`
- `type_text`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
