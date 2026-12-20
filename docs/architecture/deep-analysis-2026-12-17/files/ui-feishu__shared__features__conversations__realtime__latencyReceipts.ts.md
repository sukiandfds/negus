# ui-feishu/shared/features/conversations/realtime/latencyReceipts.ts

- 行数：170
- 概括：导出 beginLatencySend、latencySendMetadata、latencyChatActive、latencyConnection、latencySelected、latencyVisibility

## 依赖

- `../../../shared/api/http`
- `../model/types`
- `react`

## 导出

- `function beginLatencySend` (thread:string, submission:string) {
- `function latencySendMetadata` (thread:string, submission:string) {
- `function latencyChatActive` (active:boolean) {
- `function latencyConnection` (isConnected: boolean) {
- `function latencySelected` (thread: string) {
- `function latencyVisibility` () {
- `function latencyPageLeft` () {
- `function latencyReceived` (thread: string, message: SessionMessage, eventNo:number, stamp?:Stamp) {
- `function useLatencyBody` (thread: string, message: SessionMessage, eligible: boolean) {

## 内部/顶层函数

- `schedule`
- `flush`
- `add`
- `matching`
- `presence`
- `latencyPhase`

## 接口路径

- `/api/ops/latency/receipt`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
