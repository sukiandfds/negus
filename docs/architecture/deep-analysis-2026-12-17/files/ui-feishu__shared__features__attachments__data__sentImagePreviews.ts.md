# ui-feishu/shared/features/attachments/data/sentImagePreviews.ts

- 行数：45
- 概括：Transfer the decoded draft URL to the confirmed media path. Mounted thumbnails keep their URL even if their entry leaves the recent-preview cache.

## 文件说明

Transfer the decoded draft URL to the confirmed media path. Mounted thumbnails keep their URL even if their entry leaves the recent-preview cache.

## 导出

- `function rememberSentImage` (submissionId: string, index: number, url: string, size: number) {
- `const sentImage` = (submissionId?: string, index?: number) =>
- `function moveSentImages` (previous?: string, next?: string) {
- `function retainSentImage` (preview?: Preview) {

## 内部/顶层函数

- `release`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
