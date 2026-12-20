# ui-feishu/shared/shared/format/dateTime.ts

- 行数：36
- 概括：导出 localDay、formatTimestamp、formatConversationTimestamp、formatRecordedTimestamp

## 导出

- `const localDay` = (date: Date) => Number.isNaN(date.getTime()) ? ""
- `const formatTimestamp` = (value: DateValue, includeSeconds = false) => {
- `const formatConversationTimestamp` = (value: DateValue) => {
- `const formatRecordedTimestamp` = (value: DateValue) => {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
