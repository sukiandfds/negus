# ui-feishu/shared/features/group-chat/data/groupMessageState.ts

- 行数：25
- 概括：导出 createPendingAgentMessage、removePendingAgentMessages

## 依赖

- `../model/types`

## 导出

- `const createPendingAgentMessage` = ({ workId, agentId, agentName, startedAt }: PendingAgentMessageSource): GroupMessage => 
- `const removePendingAgentMessages` = (messages: GroupMessage[], agentId = "") => messages

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
