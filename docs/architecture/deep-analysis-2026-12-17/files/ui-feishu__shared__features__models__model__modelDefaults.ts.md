# ui-feishu/shared/features/models/model/modelDefaults.ts

- 行数：122
- 概括：导出 readModelDefaults、refreshModelDefaults、acceptSavedDefaults、writeModelDefaults、useModelDefaults、providerIdOf

## 依赖

- `../../../shared/api/http`
- `../../../shared/state/localCache`
- `./types`
- `react`

## 导出

- `const readModelDefaults` = (): ModelDefaults => readLocalCache(defaultsKey, validDefaults) || emptyDefaults();
- `const refreshModelDefaults` = () => {
- `const acceptSavedDefaults` = (value: ModelDefaults) => {
- `const writeModelDefaults` = async (next: Omit<ModelDefaults, "archivedProviderIds">) => {
- `function useModelDefaults` (): ModelDefaults {
- `const providerIdOf` = (entry: CodexModel) => (
- `const providerIdForModel` = (models: CodexModel[], model: string) => (
- `const channelProviderId` = (entry: { id: string; modelKey?: string }) => {
- `const chooseEffort` = (entry: CodexModel | undefined, preferred = "") => {
- `const resolveVisibleModel` = (

## 接口路径

- `/api/model-defaults`
- `/api/model-defaults/selection`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
