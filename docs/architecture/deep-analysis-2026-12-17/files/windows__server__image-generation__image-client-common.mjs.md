# windows/server/image-generation/image-client-common.mjs

- 行数：185
- 概括：导出 collectImageSources、outputFromBody、mimeFromPath、extensionFromMime、readImageResponse

## 依赖

- `./image-model-error.mjs`
- `node:path`

## 导出

- `const collectImageSources` = (body) => Array.from(imageSources(body, "save"), item => item.source);
- `const outputFromBody` = (body) => {
- `const mimeFromPath` = (filePath) => mimeByExtension.get(path.extname(filePath).toLowerCase()) || "application/
- `const extensionFromMime` = (mime) => extensionByMime.get(mime) || "";
- `const readImageResponse` = async (response, provider) => {

## 存储键/事件名

- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
