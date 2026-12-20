# ui-feishu/shared/shared/api/occupation.ts

- 行数：16
- 概括：One reason and one conversation-scoped notice for every rejected operation.

## 文件说明

One reason and one conversation-scoped notice for every rejected operation.

## 导出

- `const occupationText` = "该对话正在被 Codex 占用中";
- `const isOccupied` = (reason = "") => /active writer/iu.test(reason) || reason === occupationText;
- `const occupationNotices` = {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
