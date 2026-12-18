# windows/server/models/provider-probe.mjs

- 行数：58
- 概括：导出 responseText、readProviderReply、createProviderProbe

## 依赖

- `./model-capabilities.mjs`
- `./provider-model-catalog.mjs`

## 导出

- `const responseText` = (payload) => (payload?.output || [])
- `function readProviderReply` (response) {
- `const createProviderProbe` = ({ resolveDraft, fetchImpl = globalThis.fetch }) => async (input) => {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
