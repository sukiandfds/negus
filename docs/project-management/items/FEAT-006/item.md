---
id: FEAT-006
type: maintenance
title: 固定公网入口与正式访问控制
category: maintenance
priority: null
status: in_progress
updated_at: 2026-12-23 17:40 +08:00
source: docs/negus-knowledge/features/feature-records/FEAT-006-stable-remote-access.md
related: [FEAT-004, FEAT-009]
---

# 固定公网入口与正式访问控制

## 用户原话

历史功能文档未保存原始用户原话，待补录；不能根据文件内容倒推原话。

2026-11-12，来源：当前对话。用户原话：“3.写入需求表，表明这个功能暂不需要。”对应上一轮讨论中的“错误令牌限速”。

## 当前有效决定

错误令牌限速不纳入 Negus 访问控制需求。不因同一地址累计错误访问令牌次数而返回 429，不为此保留可信代理接线；访问控制只校验 query token 和 Cookie，错误凭证始终返回 401。

## 助手初步理解

该部分原始对话上下文未被独立保存，初步理解待补录。

## 简短摘要

让用户在外出时通过稳定入口访问本机项目服务。

## 具体内容

使用场景：用户在手机或外部网络打开面板并继续操作本机项目。

当前体验：固定域名可以访问，纯文字和已有图片读取正常；但公网发送图片明显缓慢，同一张约 120 KB 图片本机上传约 0.1 秒，公网约 10-16 秒。VPN 可能改善线路，但不稳定，不能作为长期依赖。

交互变化：继续验证稳定线路、访问控制和恢复边界，不在本轮扩大基础设施改动。

## 预计效果

用户保存一个固定入口即可从外部访问，并能区分线路中断、网页服务停止和 Codex 任务状态。

## 关联条目

`FEAT-004`、`FEAT-009`

## 当前状态

进行中。

## 当前证据

- `docs/negus-knowledge/features/feature-records/FEAT-006-stable-remote-access.md`

### 2026-11-20 公网上传线路

本次对话确认采用上海 COS 承载附件字节，Negus 公网入口继续承载身份验证和消息。公网传输和原件交付的有效决定见 [FEAT-003](../FEAT-003/item.md)。后端通过 NEGUS_COS_CONFIG 或用户目录 .config/negus/cos-uploads.json 读取 bucket、region、origin、secretId、secretKey。存储桶保持私有，CORS 仅放行 Negus 来源的 PUT 和 content-type，临时对象前缀为 negus/drafts/。

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** ingress_status 返回 configured=true、running=true；share_link 返回 /?thread=<id>。公网访问鉴权由 http/access-control.mjs 与 request-handler.mjs 统一执行；外部 MCP 走 /mcp/muse 的 Bearer 授权。
- **涉及文件：** scripts/negus-tunnel.mjs；scripts/negus-tunnel-config.mjs；windows/server/http/{access-control,request-handler}.mjs；windows/server/media/cos-attachments.mjs；windows/server/external-assistant/{access,routes}.mjs。
- **共用与差异：** 网页与 MCP 使用同一站点与鉴权层；网页走 Cookie/令牌，MCP 走接入凭证。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)

## 2026-12-23 删除网页访问令牌拦截

用户原话：“吃屎吧这个傻逼逻辑赶紧删掉”。

本条替代 2026-11-12 的网页访问规则：删除网页与 `/api/`、`/events` 的 query token/Cookie 校验、Cookie 下发及“访问令牌无效，请使用启动命令输出的完整链接”提示。普通链接、书签和 PWA 直接进入，分享链接不再附带 token。外部助手 `/mcp/muse` 的 Bearer 接入凭证保留。
