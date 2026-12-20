# windows/server/employees/models.mjs

- 行数：203
- 概括：导出 pendingForSend、employeeModels

## 依赖

- `../conversations/conversation-input.mjs`
- `../conversations/conversation-provider-handoff.mjs`
- `../models/model-provider-config.mjs`
- `../models/reasoning-efforts.mjs`
- `./employee-model.mjs`
- `./sessions.mjs`

## 导出

- `const pendingForSend` = (employee, status) => status.active ? null : employee.pendingModelSettings;
- `function employeeModels` ({

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
