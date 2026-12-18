# ui-feishu/shared/shared/api/projectEvents.ts

- 行数：42
- 概括：Secondary views subscribe to the conversation transport instead of opening more SSE sockets.

## 文件说明

Secondary views subscribe to the conversation transport instead of opening more SSE sockets.

## 导出

- `function onFeatureChange` (listener: (feature: string) => void) {
- `function publishFeatureChange` (feature: string) {
- `function publishProjectStream` (kind: StreamKind, event: Event) {
- `function observeProjectStream` (): Subscription {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
