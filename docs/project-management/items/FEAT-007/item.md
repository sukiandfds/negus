---
id: FEAT-007
type: delivery
title: Agent 交付物生成、预览与版本管理
category: delivery
priority: P6
status: pending_review
updated_at: 2026-08-06
source: docs/negus-knowledge/features/feature-records/FEAT-007-agent-artifacts.md
related: [FEAT-008]
---

# Agent 交付物生成、预览与版本管理

## 用户原话

历史功能文档未保存原始用户原话，待补录；不能根据文件内容倒推原话。

## 助手初步理解

该部分原始对话上下文未被独立保存，初步理解待补录。

## 简短摘要

让 Agent 交付的文件有稳定版本、预览和审核入口。

## 具体内容

使用场景：用户需要查看 Agent 生成的成果、版本和验证结果。

当前体验：M1 已实现交付物发布、预览、版本和审核，等待真实体验。

交互变化：把成果物、版本、文件和验证证据关联到交付条目。

## 预计效果

用户能在对话或项目记录中找到成果、预览或下载它，并明确知道当前版本是否通过审核。

## 关联条目

`FEAT-008`

## 当前状态

已实现并已进入提交历史；当前等待用户体验确认，不再列为未提交开发。

## 当前证据

- `docs/negus-knowledge/features/feature-records/FEAT-007-agent-artifacts.md`

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** artifact_list 返回 markdown/html/pdf 成果及版本状态；artifact_open(format=original) 返回文件编号/名称/大小。未触发 artifact_record、publish 与 review（涉及写入/本人审批）。
- **涉及文件：** windows/server/artifacts/{artifact-service,routes,web-output-service}.mjs；windows/server/agent-sharing/{agent-publication-service,routes}.mjs；windows/server/external-assistant/{tools,approval-tools,output-tools}.mjs；ui-feishu/shared/features/agent-sharing/*。
- **共用与差异：** MCP 读同一 artifacts 存储；发布与审批复用 agent-sharing 服务。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
