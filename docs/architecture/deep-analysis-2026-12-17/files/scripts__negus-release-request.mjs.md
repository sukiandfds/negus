# scripts/negus-release-request.mjs

- 行数：211
- 概括：导出 workspace、submit、releaseBlocker、advance、releaseCommand

## 依赖

- `./negus-frontend.mjs`
- `./negus-release-policy.mjs`
- `./negus-reviewed-source.mjs`
- `./negus-service-common.mjs`
- `./negus-supervisor.mjs`
- `node:crypto`
- `node:fs/promises`
- `node:path`
- `node:url`

## 导出

- `function workspace` () { return (await reviewedScope()).scope; }
- `function submit` (id, manifest) {
- `function releaseBlocker` (cfg) {
- `function advance` (deps = production) {
- `function releaseCommand` (args) {

## 内部/顶层函数

- `recheck`

## 接口路径

- `/api/maintenance`
- `/api/version`

## 环境变量

- `NEGUS_UI_STATE_ROOT`

## 存储键/事件名

- `node:crypto`
- `node:path`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
