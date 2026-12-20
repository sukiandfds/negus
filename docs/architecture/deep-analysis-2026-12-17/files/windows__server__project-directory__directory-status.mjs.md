# windows/server/project-directory/directory-status.mjs

- 行数：51
- 概括：导出 clean、publicStatus、employeeWorkStatus、latestTimestamp

## 导出

- `const clean` = (value, maxLength = 240) => String(value || "").trim().slice(0, maxLength);
- `const publicStatus` = (value) => {
- `const employeeWorkStatus` = (mainStatus, groups, tasks) => {
- `const latestTimestamp` = values => {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
