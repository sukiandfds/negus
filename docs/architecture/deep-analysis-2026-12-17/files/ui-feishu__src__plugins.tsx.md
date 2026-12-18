# ui-feishu/src/plugins.tsx

- 行数：45
- 概括：导出 plugins、pluginSection、PluginPage

## 依赖

- `../shared/shared/api/recordUse`
- `lucide-react`
- `react`

## 导出

- `const plugins` = __PLUGINS__.flatMap(({ id, view, name, icon, load }) => {
- `const pluginSection` = (view: string) => plugins.find(plugin => plugin.view === view)?.id;
- `function PluginPage` ({ section, onBack }: { section: string; onBack: () => void }) {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
