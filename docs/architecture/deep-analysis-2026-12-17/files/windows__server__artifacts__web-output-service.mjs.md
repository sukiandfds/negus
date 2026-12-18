# windows/server/artifacts/web-output-service.mjs

- 行数：269
- 概括：导出 isWebOutputRequest、validateHtmlFile、validatePdfFile、findEdgeBinary、renderPdfWithEdge、createWebOutputService

## 依赖

- `node:child_process`
- `node:crypto`
- `node:fs/promises`
- `node:os`
- `node:path`

## 导出

- `const isWebOutputRequest` = (text) => {
- `const validateHtmlFile` = async (file) => {
- `const validatePdfFile` = async (file) => {
- `const findEdgeBinary` = async (configured = process.env.EDGE_BIN || process.env.CHROME_BIN) => {
- `const renderPdfWithEdge` = async ({ url, outputFile, edgeBin, timeoutMs = 60_000, spawnProcess = spawn }) => {
- `const createWebOutputService` = ({

## 环境变量

- `CHROME_BIN`
- `EDGE_BIN`
- `PATH`

## 存储键/事件名

- `node:crypto`
- `node:os`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
