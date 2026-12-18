# windows/server/execution/codex-launch.mjs

- 行数：163
- 概括：导出 providerSettings、streamRetryArguments、modelProviderNoProxyHosts、resolveCodexCommand、buildAppServerEnvironment

## 依赖

- `../connections/github-runtime.mjs`
- `@iarna/toml`
- `node:child_process`
- `node:fs`
- `node:os`
- `node:path`

## 导出

- `function providerSettings` (home) {
- `const streamRetryArguments` = (home, providers = providerSettings(home)) => {
- `const modelProviderNoProxyHosts` = (home, providers = providerSettings(home)) => {
- `const resolveCodexCommand` = () => {
- `const buildAppServerEnvironment` = ({

## 环境变量

- `APPDATA`
- `CODEX_APP_SERVER_BIN`
- `LOCALAPPDATA`
- `NEGUS_INSTALL_ROOT`
- `USERPROFILE`

## 存储键/事件名

- `node:fs`
- `node:os`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
