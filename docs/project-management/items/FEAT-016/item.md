---
id: FEAT-016
type: feature
title: 项目统一更名为 negus
category: maintenance
priority: P1
status: implemented_pending_review
updated_at: 2026-08-05 09:28 +08:00
source: docs/negus-knowledge/features/feature-records/FEAT-016-project-identity-negus.md
related: [FEAT-004, FEAT-006]
owner: product_and_runtime
product_base_commit: f1ac9774927c11a6ace7692b0c4766052776032c
product_commit: 7ae65d5284e893138ab8edd00ff0ae0166968618
docs_commit: 7ae65d5284e893138ab8edd00ff0ae0166968618
audited_product_commit: pending
sync_status: committed
next_action: 用户刷新电脑和手机 PWA，确认 negus 名称、N 图标和旧会话数据均正常
last_user_visible_change: 界面、PWA、群聊、图标和 GitHub 仓库已统一为 negus，旧浏览器数据保留兼容
---

# 项目统一更名为 negus

## 用户原话

> 整个项目，我想改名为 negus。评估一下如何高效改动好。

> 请你完成修改。

## 预计效果

网页、PWA、群聊、GitHub 仓库和本地项目目录使用统一的 `negus` 名称；固定网址和既有数据不因改名失效。

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** 2026-12-14 核对 package.json 名称为 negus；无 MCP 入口。
- **涉及文件：** package.json；README.md。
- **共用与差异：** —
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
