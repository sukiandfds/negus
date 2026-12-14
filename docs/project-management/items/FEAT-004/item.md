---
id: FEAT-004
type: feature
title: PWA、设备身份与移动/平板入口
category: delivery
priority: null
status: pending_review
updated_at: 2026-07-28 17:43 +08:00
source: docs/negus-knowledge/features/feature-records/FEAT-004-pwa-device-identity.md
related: [FEAT-006]
---

# PWA、设备身份与移动/平板入口

## 用户原话

历史功能文档未保存原始用户原话，待补录；不能根据文件内容倒推原话。

## 助手初步理解

该部分原始对话上下文未被独立保存，初步理解待补录。

## 简短摘要

让手机、iPad 和电脑浏览器可以识别设备并继续使用面板。

## 具体内容

使用场景：用户从手机、iPad 或电脑打开面板并跨设备使用。

当前体验：已有移动/平板适配和 PWA 更新提示，真实 PWA 更新流程仍待原开发电脑验证。

交互变化：保留设备身份、连接状态和安全刷新提示，避免更新时无提示打断任务。

## 预计效果

用户可以在不同设备打开同一个面板，知道当前连接的是哪台电脑，更新时不会被突然踢出正在进行的任务。

## 关联条目

`FEAT-006`

## 当前状态

待体验。

## 当前证据

- `docs/negus-knowledge/features/feature-records/FEAT-004-pwa-device-identity.md`

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** 静态确认 manifest.webmanifest 与 sw.js 存在；未做手机/平板浏览器实测，无对应 MCP 操作。
- **涉及文件：** ui-feishu/public/manifest.webmanifest；ui-feishu/public/sw.js；windows/server/http/system-routes.mjs；ui-feishu/shared/features/device/hooks/useDeviceInfo.ts。
- **共用与差异：** 无跨 MCP 业务操作。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
