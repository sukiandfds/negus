---
id: PM-001
type: feature
title: 独立项目管理系统
category: development
priority: P1
status: pending_review
updated_at: 2026-08-06
source: docs/negus-knowledge/planning/PROJECT_PROGRESS_DEVELOPMENT_PLAN_2026-08-02.md
related: []
---

# 独立项目管理系统

## 用户原话

不要和原来的文件混在一起，新建一个文件夹进行开发。请你重新对齐行业标准，然后进行开发。不要自己想当然。

## 助手初步理解

用户要求建立与既有功能开发档案隔离的项目管理数据源，先依据行业标准确定数据和展示结构，再开始开发，不能继续把旧页面或旧文档当成新系统的基础。

## 简短摘要

建立独立、可维护、可被 AI 快速定位的项目管理数据和页面。

## 具体内容

使用场景：用户需要查看项目计划、条目状态和更新记录。

当前体验：旧进度页直接读取旧功能索引，详情、日志和摘要混在同一页。

交互变化：新增独立目录、条目文件夹、当前快照文件和追加式更新日志；首页只展示摘要信息。

## 预计效果

使用场景：用户或新的 AI 助手进入项目管理页。

修改后体验：先看到当前计划、进行中条目和简短摘要，需要时再打开详情和日志。

完成判定：旧功能文档不被新页面直接改写，新系统可以通过目录文件定位每个条目的独立文件。

## 关联条目

暂无。

## 当前状态

项目管理目录、结构化读取器、摘要接口、分类列表、详情面板和更新日志页面已经进入提交历史；当前只剩页面体验确认和本次状态记录同步，不再标记为“已实现未提交”。

## 当前证据

- `docs/project-management/INDEX.md`
- `docs/project-management/SCHEMA.md`

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** 本机 project_entries/entry_get/progress/status 成功，生产 MCP 读回目录、需求与进度。网页同条记录待对读。
- **涉及文件：** docs/project-management/{INDEX.md,SCHEMA.md}；windows/server/project-management/{store,routes,page-drafts}.mjs；windows/server/project-entries/{markdown,scope}.mjs；windows/server/external-assistant/project-tools.mjs；ui-feishu/shared/features/project-management/*；网页 windows/server/project-management/routes.mjs；MCP windows/server/external-assistant/project-tools.mjs；共用 project-management/store.mjs 与 project-progress/store.mjs。
- **共用与差异：** MCP project_* 与网页 /api/project-management 共用同一 store。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
- **底稿：** [生产调用索引.tsv](../../../../work/quality-audit-20261214/生产调用索引.tsv) · [网页-MCP-共用链路.tsv](../../../../work/quality-audit-20261214/网页-MCP-共用链路.tsv)
