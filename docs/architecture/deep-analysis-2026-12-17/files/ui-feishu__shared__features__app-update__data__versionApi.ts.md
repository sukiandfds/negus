# ui-feishu/shared/features/app-update/data/versionApi.ts

- 行数：8
- 概括：导出 fetchWebVersion

## 依赖

- `../../../shared/api/http`

## 导出

- `const fetchWebVersion` = (signal?: AbortSignal) => fetchJson<WebVersion>("/api/version", signal);

## 接口路径

- `/api/version`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
