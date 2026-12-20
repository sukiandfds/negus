# windows/server/connections/cloudflare.mjs

- 行数：109
- 概括：导出 cloudflareUrl、callbackPath、createCloudflareConnection

## 依赖

- `../../../scripts/negus-service-common.mjs`
- `@modelcontextprotocol/client`
- `node:crypto`
- `node:fs/promises`
- `node:path`

## 导出

- `const cloudflareUrl` = 'https://mcp.cloudflare.com/mcp';
- `const callbackPath` = '/integrations/cloudflare/callback';
- `const createCloudflareConnection` = ({ directory = runtime, authorize = auth, fetchImpl = fetchBounded, createClient = () =>

## 存储键/事件名

- `node:crypto`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
