# scripts/negus-releases.mjs

- 行数：160
- 概括：导出 releaseStateFile、releasesRoot、verifyRelease、smokeRelease、snapshotRelease

## 依赖

- `, release.loaderScript] : [];
    child = spawn(process.execPath, [...imports, release.entryScript, `
- `./negus-frontend.mjs`
- `./negus-reviewed-source.mjs`
- `./negus-service-common.mjs`
- `node:child_process`
- `node:crypto`
- `node:events`
- `node:fs/promises`
- `node:net`
- `node:os`
- `node:path`
- `node:util`

## 导出

- `const releaseStateFile` = path.join(runtime, "negus-release-state.json");
- `const releasesRoot` = path.join(runtime, "releases");
- `const verifyRelease` = async (release) => {
- `const smokeRelease` = async (release, inputRoot = sourceRoot) => {
- `const snapshotRelease` = async ({ revision, build = false, fixedRoot, source } = {}) => {

## 内部/顶层函数

- `assembleRelease`

## 接口路径

- `/api/project`
- `/api/version`

## 环境变量

- `NEGUS_GIT_BIN`

## 存储键/事件名

- `node:crypto`
- `node:events`
- `node:net`
- `node:os`
- `node:path`
- `node:util`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
