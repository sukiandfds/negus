---
id: FEAT-024
type: feature
title: 对话转发与公共摘要
category: development
priority: P2
status: handoff_pending
updated_at: 2026-12-25
source: docs/negus-knowledge/features/feature-records/FEAT-024-conversation-forwarding.md
related: [FEAT-001, FEAT-002, FEAT-003]
---

# 对话转发与公共摘要

## 用户原话

2026-12-25 用户原话：“比如我就是想要在一个对话中安排助手给另一个对话发送，也应该要做到。我说的不是扩大权限，而是缩小权限”“可以。快速完成”

助手派工说明（对应已确认的第三项）：“删除 forward_targets 的本项目过滤，复用网页共用可转发列表，排除自身及不可用目标，更新入口说明。主动发送按指定目标，保留跨项目跨员工，不加权限或兜底。”

沿用 FEAT-025 的 2026-12-20 决定，替代 12 月 14 日审查记录中的跨项目审批和范围限制。网页对话菜单“转发”和 MCP conv_forward 的 forward_targets 使用同一列表。项目参数用于定位来源。普通对话和员工主对话按实际可用状态列出，排除来源、归档、待打开、原生子代理和项目占位项。主动发送使用指定目标，不随转发列表变化。

## 简短摘要

从会话菜单转发用户原话与助手最终回复的快照到另一个普通对话或员工主对话，不调用摘要模型。

## 具体内容

转发读取完整可见记录、生成带来源范围的原文快照，并让目标助手先理解内容、等待用户下一步指令。复制等同于在最后一条消息处创建分支；独立摘要服务不再被复制或转发流程隐式调用。

## 预计效果

用户可以把一段对话交给另一个助手继续处理，目标明确知道这是转发的历史内容，不误执行其中的旧指令。

## 当前状态

2026-12-25 助手核验：线上从本任务查询只返回 1 项。工作区用真实 MCP 读取的普通项目及两个员工项目目录样本，对照网页 GET /api/conversation-forward/targets 和 forward_targets。网页共 9 项，各自去掉来源后 8 项，逐项编号与顺序一致，跨项目及跨员工目标解析一致。排除 5 个原生子代理及员工非主对话。未实际发送，未发布，线上网页及 MCP 待复验。

涉及文件：windows/server/conversation-forward/{selection,conversation-forward-service}.mjs、external-assistant/{conversation-tools,submission-access}.mjs 和 external-assistant/mcp-groups/CONV.json。网页仍使用 ConversationActions.tsx 的 openForward。

转发、分支、队列投递和快照保存已有实现，20 项定向测试记录通过；真实手机点击和真实会话投递仍待用户验收。

## 当前证据

- `docs/negus-knowledge/features/feature-records/FEAT-024-conversation-forwarding.md`
- `ui-feishu/shared/features/conversations/components/ConversationActions.tsx`
- `windows/server/routes/conversation-forward-routes.mjs`
- `windows/server/conversation-forward-service.mjs`

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** 本机 forward_targets 已排除来源。隔离 MCP 发送跨项目转发申请，网页确认前目标无正文，确认后同目标读到结果；凭证撤销或超范围拒绝。生产本单仅一员工项目，无受权目标，未生产发送。
- **涉及文件：** windows/server/conversation-forward/{conversation-forward-service,routes,selection}.mjs；windows/server/conversations/conversation-summary-service.mjs；windows/server/external-assistant/history-tools.mjs；ui-feishu/shared/features/conversations/components/ConversationActions.tsx；网页 ForwardMessageDialog.tsx；MCP external-assistant/history-tools.mjs 的 forward/executeForward；共用 external-assistant/approvals.mjs 与现有 conversationForward 投递。
- **共用与差异：** MCP 转发/摘要调用同一 conversation-forward 服务。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
- **底稿：** [隔离-MCP可撤回及确认.log](../../../../work/quality-audit-20261214/隔离-MCP可撤回及确认.log) · [网页-MCP-共用链路.tsv](../../../../work/quality-audit-20261214/网页-MCP-共用链路.tsv)
