# negus-plugins/image-border/shared/border.mjs

- 行数：189
- 概括：导出 DEFAULT_SIZE、borderDefaults、MAX_OUTPUT_PIXELS、originalOutputSize、renderBorderedImage

## 导出

- `const DEFAULT_SIZE` = { width: 1040, height: 1581 };
- `const borderDefaults` = { format: 'jpeg', quality: 100, previewQuality: 82, optimize: true, high: 30, midHigh: 1
- `const MAX_OUTPUT_PIXELS` = 4096 * 3072;
- `const originalOutputSize` = (width, height) => {
- `function renderBorderedImage` (image, options = {}, createCanvas = browserCanvas) {

## 内部/顶层函数

- `borderFilename`
- `borderLayout`
- `applyPrintProfile`
- `boxBlur`
- `processPhoto`
- `browserCanvas`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
