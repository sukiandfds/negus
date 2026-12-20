# ui-feishu/shared/features/project-management/data/projectManagementApi.ts

- 行数：14
- 概括：导出 fetchProjectManagement、fetchProjectManagementEntry、createProjectPageDraft

## 依赖

- `../../../shared/api/http`
- `../model/types`

## 导出

- `const fetchProjectManagement` = (projectId: string, signal: AbortSignal) =>
- `const fetchProjectManagementEntry` = (projectId: string, entryId: string, signal: AbortSignal) =>
- `const createProjectPageDraft` = (projectId: string, input: { request: string; location: string }) =>

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
