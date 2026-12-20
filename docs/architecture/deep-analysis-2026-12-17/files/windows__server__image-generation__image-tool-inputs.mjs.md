# windows/server/image-generation/image-tool-inputs.mjs

- 行数：15
- 概括：导出 imageProviderOptions、imageReferenceIndex、imageProviderArgs

## 依赖

- `zod`

## 导出

- `const imageProviderOptions` = {
- `const imageReferenceIndex` = max => z.int().min(1).max(max).optional();
- `function imageProviderArgs` (input) {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
