# scripts/negus-tunnel-config.mjs

- 行数：41
- 概括：导出 normalizeHostname、tunnelNameFor、credentialsFileFor、writeTunnelConfig、extractTunnelId

## 依赖

- `node:crypto`
- `node:fs/promises`
- `node:os`
- `node:path`

## 导出

- `const normalizeHostname` = (value) => {
- `const tunnelNameFor` = (hostname) => {
- `const credentialsFileFor` = (tunnelId) => path.join(os.homedir(), ".cloudflared", tunnelId + ".json");
- `const writeTunnelConfig` = async (configFile, port, state) => {
- `const extractTunnelId` = (output) => {

## 存储键/事件名

- `node:crypto`
- `node:os`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
