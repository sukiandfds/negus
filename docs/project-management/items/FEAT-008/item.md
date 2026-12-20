---
id: FEAT-008
type: delivery
title: HTML 网页生成与 PDF 双文件交付
category: delivery
priority: P6
status: pending_review
updated_at: 2026-08-06
source: docs/negus-knowledge/features/feature-records/FEAT-008-html-page-pdf-generation.md
related: [FEAT-007]
---

# HTML 网页生成与 PDF 双文件交付

## 用户原话

历史功能文档未保存原始用户原话，待补录；不能根据文件内容倒推原话。

## 助手初步理解

该部分原始对话上下文未被独立保存，初步理解待补录。

## 简短摘要

让 Agent 可以生成可预览的 HTML，并同时交付 PDF 版本。

## 具体内容

使用场景：用户需要查看、下载或审核 Agent 生成的网页和 PDF 成果。

当前体验：已完成静态 HTML、Edge 转 PDF、安全网页打开和群聊双文件发布，等待真实体验。

交互变化：保持 HTML/PDF 为交付物的两个明确版本，不混入普通附件逻辑。

## 预计效果

用户可以直接预览网页、下载 PDF，并知道两个文件属于同一份 Agent 成果。

## 关联条目

`FEAT-007`

## 当前状态

已实现并已进入提交历史；当前等待用户体验确认，不再列为未提交开发。

## 当前证据

- `docs/negus-knowledge/features/feature-records/FEAT-008-html-page-pdf-generation.md`

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** 读取现有成果确认 index.html 与 result.pdf 均存在且 ready；web_output_create 已注册，未触发新生成。
- **后续代码审核：** M10 浏览器路径配置已通过代码审核，生产原入口待复验。
- **涉及文件：** windows/server/artifacts/{web-output-service,routes}.mjs；windows/server/external-assistant/output-tools.mjs；ui-feishu/shared/features/conversations/components/ExternalWorkResult.tsx。
- **共用与差异：** MCP 与网页共用成果存储；生成动作由同一服务执行。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
