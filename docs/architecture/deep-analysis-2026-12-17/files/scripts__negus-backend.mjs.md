# scripts/negus-backend.mjs

- 行数：181
- 概括：导出 checkBackend、startBackend、stopOwnedBackend、resumeReleaseTasks、stopWhenIdle、backendAction

## 依赖

- `, loader] : []);
  const owner = await identity(pid, entry);
  const state = { pid, entryScript: entry, ...(loader ? { loaderScript: loader } : {}), port: cfg.port, startedAt: new Date().toISOString(), processStarted: owner?.started,
    observerPort: cfg.observerPort, project: cfg.project, webRoot: cfg.webRoot, deviceName: cfg.deviceName };
  await writeJson(stateFile, state);
  cfg.state = state;
  for (let i = 0; i < 30; i++) {
    if ((await checkBackend(cfg)).state === `
- `node:fs/promises`
- `node:path`
- `node:url`

## 导出

- `const checkBackend` = async (cfg) => {
- `const startBackend` = async (cfg, entryScript, loaderScript) => {
- `const stopOwnedBackend` = async (cfg) => {
- `function resumeReleaseTasks` (cfg, job) {
- `const stopWhenIdle` = async (cfg, { stop = stopOwnedBackend, releaseId, handoff = false, beforeStop = async ()
- `const backendAction` = async (action) => withLock("negus-service-operation", async () => {
- `const main` = async (args = process.argv.slice(2)) => {

## 接口路径

- `/api/maintenance`
- `/api/project`

## 存储键/事件名

- `node:path`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
