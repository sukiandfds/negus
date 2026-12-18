# windows/server/status-panel/resources.mjs

- 行数：46
- 概括：导出 digest、taskThreadIds、taskRows、panelSignals

## 依赖

- `node:crypto`

## 导出

- `const digest` =value=>createHash('sha256').update(JSON.stringify(value)).digest('base64url').slice(0,22)
- `function taskThreadIds` (source, execution) {
- `function taskRows` (tasks){
- `function panelSignals` ({readAutomations,agentTasks}){

## 内部/顶层函数

- `versions`

## 存储键/事件名

- `node:crypto`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
