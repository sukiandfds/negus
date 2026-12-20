---
id: FEAT-012
type: feature
title: 消息内容快捷复制
category: development
priority: P2
status: pending_review
updated_at: 2026-08-06
source: docs/negus-knowledge/features/feature-records/FEAT-012-conversation-copy.md
related: [FEAT-001]
---

# 消息内容快捷复制

## 用户原话

内容快捷复制按钮。

## 助手初步理解

在每条已保存消息附近增加一个轻量复制入口，让用户不用手动选中文本即可复制消息内容。

## 简短摘要

一键复制对话消息原始内容。

## 具体内容

使用场景：用户在手机或电脑查看 Codex 回复，需要把原始 Markdown、代码或文本转发到其他位置。

当前体验：已保存消息下方提供复制按钮；复制不改变对话，也不触发服务端请求。

## 预计效果

点击后立即复制原始内容，代码、换行和 Markdown 标记保持不变；失败时看到明确失败状态，不丢失消息。

## 关联条目

`FEAT-001`

## 当前状态

已实现并已进入提交历史，等待用户在手机和电脑浏览器实际点击确认。

## 当前证据

- `docs/negus-knowledge/features/feature-records/FEAT-012-conversation-copy.md`
- `web-ui/src/features/conversations/components/MessageActions.tsx`

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** 本机 message_copy 与 message_get 一致。生产同一真实消息经 message_copy 得到的可复制文本与同消息正文一致（f5c666c6-8f6f-4c7d-a8f5-a2c07014510b）；网页剪贴板和其它格式未做同一末步。
- **涉及文件：** ui-feishu/shared/features/conversations/components/MessageActions.tsx；windows/server/external-assistant/history-tools.mjs；windows/server/conversations/conversation-copy.mjs；网页 ConversationView.tsx 的 copyText、MessageActions.tsx 的 copyWithFallback；MCP external-assistant/file-tools.mjs 的 message_copy、history-tools.mjs 的 getMessage；共用 conversation-history-routes.mjs 的消息源。
- **共用与差异：** MCP 与网页都从同一消息内容块生成可复制文本。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
- **底稿：** [第三批-真实末步读回.json](../../../../work/quality-audit-20261214/第三批-真实末步读回.json) · [网页-MCP-共用链路.tsv](../../../../work/quality-audit-20261214/网页-MCP-共用链路.tsv)
