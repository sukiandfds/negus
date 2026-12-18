# ui-feishu/shared/features/conversations/model/taskNotice.ts

- 行数：26
- 概括：导出 visibleTaskPreview、latestMessagePreview、formatBodyPreview

## 依赖

- `../../../../../windows/server/conversations/content-preview.mjs`
- `./types`

## 导出

- `function visibleTaskPreview` (text?: string): string {
- `function latestMessagePreview` (messages: SessionMessage[] = []) {
- `function formatBodyPreview` (preview: BodyPreview | string | undefined, employees: ReadonlyMap<string, string>, execut

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
