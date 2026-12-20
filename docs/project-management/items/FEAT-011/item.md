---
id: FEAT-011
type: feature
title: 浮生云算用量监控
category: development
priority: P2
status: pending_review
updated_at: 2026-08-03 00:22 +08:00
source: docs/negus-knowledge/features/feature-records/FEAT-011-fusheng-usage-monitor.md
related: [FEAT-001]
---

# 浮生云算用量监控

## 2026-12-13 当前决定（本次对话）

用户原话：“按你说的最值得取消的是每轮对话完成后的自动查询，以及展开模型菜单时附带的供应商查询。都取消吧。两个版本都修改这部分先。其他部分先不动。”

Negus 和精简版取消下文“回复完成查询”及其 2 秒延时。展开模型菜单只读本地配置，见 [FEAT-022](../FEAT-022/item.md#menu-local)。打开钱包和点击刷新各查询一次。验收时检查 useUsageMonitor、UsageSummaryControl 的请求和余额显示。

## 用户原话

需要更新日期时间、分组倍率、今日用量，然后可以点击查看详情。就在我们的标题栏多加一个显示的组件。页面打开不查询，回复完成查询；固定显示 `gpt 易燃易爆炸`，点击详情查看其他分组和详细信息。

## 助手初步理解

在单人 Codex 标题栏增加一个低干扰用量组件，不进行后台轮询；每轮真实回复完成后更新，标题栏突出固定 GPT 分组，点击后查看账户和全部分组数据。

## 简短摘要

在 Codex 标题栏查看浮生云算今日消耗、倍率和更新时间。

## 具体内容

使用场景：用户在网页版 Codex 连续开发时，不离开当前对话即可判断当日用量。

当前体验：代码和构建已完成，后端服务尚未重启；页面打开不查询，完成后的真实触发待体验。

交互变化：桌面显示固定 GPT 倍率、今日金额和更新时间；手机显示今日金额；点击查看请求数、Token、余额、历史用量和全部分组倍率。

## 预计效果

每轮回复完成约 2 秒后标题栏更新一次，同一 Turn 的多设备请求被合并。查询失败保留旧数据，不影响对话发送和回复。

## 关联条目

`FEAT-001`

## 当前状态

已实现，等待服务重启和用户体验。

## 当前证据

- `docs/negus-knowledge/features/feature-records/FEAT-011-fusheng-usage-monitor.md`
- `web-ui/src/features/usage-monitor/`
- `windows/server/fusheng-usage-service.mjs`
- `windows/tests/fusheng-usage-service.test.mjs`

2026-11-23 入口迁移：用户要求「下方‘配置’旁边，加一个小图标，点击就查看今天花了多少额度的那个面板」。现有账户用量面板移到输入框模型设置，移除对话详情中原入口。

钱包面板提供「更新账户令牌」入口与「保存账户令牌」按钮；保存成功立即刷新当日额度。

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** usage_get 实时返回金额/请求数/token；channel_list 6 个渠道 available。凭证接口 /api/usage/fusheng/credentials 仍仅本人页面使用，MCP 不开放。
- **涉及文件：** windows/server/usage-monitor/{fusheng-usage-service,routes}.mjs；windows/server/external-assistant/tools.mjs；ui-feishu/shared/features/usage-monitor/*；ui-feishu/shared/features/models/components/ChannelManager.tsx。
- **共用与差异：** MCP usage_get 与网页 /api/usage/fusheng 共用 fusheng-usage-service。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
