# windows/server/external-assistant/workspace-tools.mjs

- 行数：129
- 概括：导出 registerWorkspaceTools

## 依赖

- `../conversations/links.mjs`
- `../desktop/desktop-automations.mjs`
- `../project-entries/scope.mjs`
- `../project-management/store.mjs`
- `../settings/profile-service.mjs`
- `../status-panel/topics.mjs`
- `./access.mjs`
- `./desktop-tools.mjs`
- `./invoke.mjs`
- `./model-tools.mjs`
- `./project-data.mjs`
- `zod`

## 导出

- `function registerWorkspaceTools` ({deps, register, thread, id, select, workError, rooms, ownedTasks}) {

## 接口路径

- `/api/agent-conversations/open`
- `/api/project-directory/pin`
- `/api/session/model`

## 注册的 MCP 工具

- `employee_growth_get`
- `employee_growth_review`
- `employee_list`
- `employee_model_set`
- `employee_open`
- `employee_rule_propose`
- `employee_status`
- `profile_candidates`
- `profile_propose`
- `profile_rules`
- `project_pin`
- `schedule_list`
- `topic_draft_put`
- `workspace_get`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
