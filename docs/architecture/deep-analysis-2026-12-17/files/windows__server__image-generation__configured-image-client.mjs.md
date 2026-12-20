# windows/server/image-generation/configured-image-client.mjs

- 行数：52
- 概括：导出 createConfiguredImageClient

## 依赖

- `./fast-image-client.mjs`
- `./happyevering-client.mjs`
- `./image-contract.mjs`
- `image-size`
- `node:fs/promises`
- `node:path`

## 导出

- `const createConfiguredImageClient` = ({ store = createImageSettingsStore(), awaitOutput = false, outputDirectory, createClien

## 环境变量

- `LYNN_IMAGE_MODEL`
- `NEGUS_FAST_IMAGE_MODEL`
- `NEGUS_IMAGE_MODEL`
- `NEGUS_IMAGE_OUTPUT_DIR`
- `NEGUS_IMAGE_PROVIDER_MODE`

## 存储键/事件名

- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
