# ui-feishu/shared/features/status-panel/TopicDetails.tsx

- 行数：121
- 概括：导出 TopicText、Requirement、TopicActions、ExpandableMatter、PeriodTopics、topicGroup

## 依赖

- `../../components/SmallTag`
- `../../shared/format/dateTime`
- `./ActivitySteps`
- `lucide-react`
- `react`

## 导出

- `function TopicText` ({text,compact=false}:{text:string;compact?:boolean}) {
- `function Requirement` ({value}:{value:string}) {
- `function TopicActions` ({actions=[],classified=false}:{actions?:TopicAction[];classified?:boolean}){
- `function ExpandableMatter` ({row,expanded,toggle,children,stable=true}:{row:MatterRow;expanded:boolean;toggle:()=>voi
- `function PeriodTopics` ({items}:{items:TopicItem[]}){
- `function topicGroup` (topic:Topic,today:string){

## 内部/顶层函数

- `fileName`
- `FileReference`
- `stageLabel`
- `topicIcon`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
