# ui-feishu/shared/features/status-panel/panelCache.ts

- 行数：94
- 概括：导出 usePanelSignal、useWarmPanelCache、usePanelRows

## 依赖

- `../../shared/api/http`
- `../../shared/api/projectEvents`
- `../conversations/data/conversationSnapshot`
- `react`

## 导出

- `function usePanelSignal` (thread:string,section:string){
- `function useWarmPanelCache` (thread:string, conversationId=''){
- `function usePanelRows` <T extends Row>(thread:string,section:string,revision:string,turn='',conversationId=''){

## 内部/顶层函数

- `restore`
- `save`
- `panelKey`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
