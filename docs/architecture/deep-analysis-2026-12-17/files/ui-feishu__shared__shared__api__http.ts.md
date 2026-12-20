# ui-feishu/shared/shared/api/http.ts

- 行数：98
- 概括：导出 HttpError、hasAccessToken、withAccessToken、fetchJson、postJson、patchJson

## 依赖

- `./occupation`

## 导出

- `class HttpError` extends Error {
- `const hasAccessToken` = true;
- `const withAccessToken` = (pathname: string, params: Record<string, string> = {}) => {
- `const fetchJson` = <T,>(pathname: string, signal?: AbortSignal) => requestJson<T>(pathname, { signal });
- `const postJson` = <T,>(pathname: string, body: unknown, signal?: AbortSignal) => requestJson<T>(pathname, 
- `const patchJson` = <T,>(pathname: string, body: unknown, signal?: AbortSignal) => requestJson<T>(pathname, 
- `const deleteJson` = <T,>(pathname: string, body: unknown, signal?: AbortSignal) => requestJson<T>(pathname, 

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
