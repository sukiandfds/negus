# ui-feishu/shared/features/status-panel/ActivitySteps.tsx

- 行数：24
- 概括：导出 icons、time、Badge、ActivitySteps

## 依赖

- `lucide-react`

## 导出

- `const icons` = {search:Globe,compact:Minimize2,review:FileSearch,goal:Target,dispatch:Network,command:S
- `const time` = (v:string|number) => new Date(v).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-di
- `function Badge` ({kind,label}:Tag){const Icon=icons[kind as keyof typeof icons]||Wrench;return <span class
- `function ActivitySteps` ({steps}:{steps:Step[]}) {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
