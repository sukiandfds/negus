# windows/server/image-generation/image-contract.mjs

- 行数：105
- 概括：导出 imageModelByResolution、normalizeImageResolution、modelForImageResolution、imageResolutionForModel、normalizeProviderImageSize、normalizeImageModelSize

## 导出

- `const imageModelByResolution` = Object.freeze({
- `const normalizeImageResolution` = (value, fallback = "1K") => {
- `const modelForImageResolution` = (value) => imageModelByResolution[normalizeImageResolution(value)];
- `const imageResolutionForModel` = (value) => (
- `const normalizeProviderImageSize` = (value, resolution = "1K") => {
- `const normalizeImageModelSize` = (value, resolution, model) => {
- `const providerImageRequestFromArgs` = (args = {}) => {

## 存储键/事件名

- `16:9`
- `1:1`
- `2:3`
- `3:2`
- `3:4`
- `4:3`
- `9:16`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
