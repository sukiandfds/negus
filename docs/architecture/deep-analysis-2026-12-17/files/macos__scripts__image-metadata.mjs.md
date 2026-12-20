# macos/scripts/image-metadata.mjs

- 行数：155
- 概括：导出 MAX_IMAGE_DIMENSION、MAX_IMAGE_PIXELS、classifyImageDimensions、readImageMetadata

## 依赖

- `node:fs/promises`
- `node:path`
- `node:url`

## 导出

- `const MAX_IMAGE_DIMENSION` = 16384;
- `const MAX_IMAGE_PIXELS` = 50_000_000;
- `function classifyImageDimensions` ({ width, height }) {
- `function readImageMetadata` (value, extension = "") {

## 内部/顶层函数

- `uint16be`
- `uint16le`
- `uint24le`
- `uint32be`
- `uint32le`
- `ascii`
- `pngDimensions`
- `jpegDimensions`
- `webpDimensions`

## 存储键/事件名

- `node:path`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
