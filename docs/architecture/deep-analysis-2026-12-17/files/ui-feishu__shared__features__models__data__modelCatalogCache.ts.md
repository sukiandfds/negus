# ui-feishu/shared/features/models/data/modelCatalogCache.ts

- 行数：22
- 概括：导出 modelCatalogFor、readModelCatalog

## 依赖

- `../../../shared/api/conversationScope`
- `../../../shared/state/localCache`
- `../model/types`

## 导出

- `const modelCatalogFor` = (conversationId = currentConversationId()) => {
- `const readModelCatalog` = () => modelCatalogFor().getSnapshot().data ?? emptyModels;

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
