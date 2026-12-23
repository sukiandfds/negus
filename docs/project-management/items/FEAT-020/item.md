---
id: FEAT-020
type: feature
title: 内测访问入口与共享链接
category: delivery
priority: null
status: retired
updated_at: 2026-12-23 17:40 +08:00
source: docs/negus-knowledge/features/feature-records/FEAT-020-beta-access-entry.md
related: [FEAT-006]
---

# 内测访问入口与共享链接

## 用户原话

功能档案只记录了“认为与分享功能重复，明确允许判断可删除后直接删除”的授权摘要，没有逐字原话；待从原始对话补录。

## 简短摘要

历史上曾增加独立“内测入口”，后来删除重复入口，统一使用原有分享链接与二维码。

## 具体内容

2026-12-23 起网页访问令牌拦截已删除（见 [FEAT-006](../FEAT-006/item.md)），分享入口直接复制当前站内地址和二维码，不再附加 token；本能力不是账号注册、成员邀请或细粒度权限系统。

## 预计效果

用户只看到一套分享入口，链接持有者能够访问当前工作区，无效访问继续被拒绝。

## 当前状态

重复的“内测入口”已删除，功能标记为已替代。分享链接保留，网页 token/Cookie 访问控制在 2026-12-23 删除；真实手机和公网体验不是本条目新增开发内容。

## 当前证据

- `docs/negus-knowledge/features/feature-records/FEAT-020-beta-access-entry.md`
- `ui-feishu/shared/features/conversation-sharing/components/ShareConversationDialog.tsx`

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** share_link 实测成功；旧内测入口无代码残留；访问控制共用。
- **涉及文件：** windows/server/http/access-control.mjs；windows/server/external-assistant/tools.mjs；ui-feishu/shared/features/conversation-sharing/components/ShareConversationDialog.tsx。
- **共用与差异：** 分享链接由共用入口生成。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
