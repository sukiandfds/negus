---
id: RESEARCH-005
type: research
title: Negus 全系统日志与用户原文提取调研
category: research
priority: P1
status: completed
updated_at: 2026-11-12 16:59 +08:00
source: docs/negus-knowledge/research/NEGUS_SYSTEM_LOGGING_RESEARCH_2026-10-06.md
related: [FEAT-001, FEAT-002, FEAT-003, FEAT-004, FEAT-005, FEAT-007, FEAT-015]
product_base_commit: 427a708fa85f4564822caeac97c6601bd97b4745
---

# RESEARCH-005：Negus 全系统日志与用户原文提取调研

## 用户原话

> 按照之前说的，我要为整个Negus系统都加入日志功能。请你先调研一下，用户能在negus上进行的操作，看看要怎么开发这个整个negus系统的日志功能。用户发送的具体内容，则后续需要被单独提取出来，分析用户的要求喜好。请你先理解我的意思。不明白的你现在问我

2026-11-12，来源：当前对话。用户原话：

> 本地历史读取失败应报告该错误，别报给用户啊，你报给用户有什么用？之前都说了，这些都应该是系统内置的后台日志会有原因，而不是前端显示给用户啊？后续做使用日志时一起做。你标记好。

## 当前有效决定

本地历史读取等技术错误的详细原因写入 Negus 内置后台使用日志，不把内部异常文本直接展示给用户。前台只保留用户能理解的必要状态。该能力与后续系统使用日志一起实现，本轮只记录需求，不修改错误展示和日志代码。

## 助手初步理解

用户希望完整了解操作、后台处理和最终呈现过程，能定位问题；提交内容需要独立保留，供以后分析要求与喜好。

## 简短摘要

完成当前源码操作清单、已有记录缺口、统一日志与原文来源方案、分阶段接入和验收矩阵。详细正文统一放在研究报告。

## 具体内容

见 [调研报告](../../../negus-knowledge/research/NEGUS_SYSTEM_LOGGING_RESEARCH_2026-10-06.md)。覆盖单聊、桌面、群聊、员工、配置、附件、成果、生图、独立 Lynn 应用及维护流程，区分当前代码、未上线实验和待验证运行状态。

## 预计效果

开发后可按同一操作查清用户提交、后台执行及页面显示；原文与系统改写分开，前端不新增调试界面。本条目不表示这些效果已实现。

## 关联条目

关联现有单聊、群聊、附件、设备、实时连续性、成果与生图功能；不改变这些条目的产品验收状态。

## 当前状态

研究 completed；功能尚未开发。仅新增研究和任务文档，未改运行代码、重启、提交或推送；原有工作区变更保留。

## 当前证据

报告包含各模块源码链接、静态事实和待执行验收矩阵。研究基线为上述 SHA 加已有工作区变更；本次不声称已部署或真实用户验收。

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** 已完成调研；操作记录能力对应 FEAT-026。
- **涉及文件：** windows/server/http/feature-usage.mjs；windows/server/external-assistant/project-events.mjs；docs/negus-knowledge/research/NEGUS_SYSTEM_LOGGING_RESEARCH_2026-10-06.md。
- **共用与差异：** —
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
