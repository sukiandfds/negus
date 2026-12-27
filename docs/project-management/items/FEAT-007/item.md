---
id: FEAT-007
type: delivery
title: Agent 交付物生成、预览与版本管理
category: delivery
priority: P6
status: pending_review
updated_at: 2026-12-27
source: docs/negus-knowledge/features/feature-records/FEAT-007-agent-artifacts.md
related: [FEAT-008]
---

# Agent 交付物生成、预览与版本管理

## 用户原话

2026-12-27，任务 `01a2b624-a853-7542-9820-15f850a184f4` 转述用户原话：“你好好优化一下流程！确保所有 negus 助手在需要时都给我公网连接来看！”

此前的历史功能文档未保存原始用户原话，待补录；不能根据文件内容倒推原话。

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


## 2026-12-27 对话附件和项目成果的公网网页预览

- 本轮交办范围为直接查看的自包含 HTML。普通对话、员工及后台回复用文件指令交付，群聊保留文件卡，项目成果按版本登记。网页显示“公网查看”、到期时间和原下载。只上传、读取历史、用户选附件均不新建链接。原报告和 PDF 沿用 FEAT-008。
- 实现选择为固定域名配置、192 位随机地址和 7 天有效期。持链接者可打开该次网页快照，原件更新不改变旧快照。过期即拒绝访问，按小时清理正文。沙箱允许内联交互，禁用同源权限、网络请求、外部资源、表单提交及顶层跳转。临时隧道或缺配置时保留下载并提示原因。
- 前端文件为 `ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx`、同名样式、`shared/shared/model/media.ts` 和 `public/sw.js`。涉及 `windows/server/media/{html-delivery,media-service,routes}.mjs`、对话 content-blocks 和历史解析、execution-tracker、群任务交付与消息入库、artifact-service、external-assistant 的成果与消息回执、negus-system-prompt。网页与 MCP 复用同一份附件或成果版本的 htmlPreview。
- 2026-12-27 开发验收。工作树隔离服务，通用 MCP 客户端与服务端进程内连接，身份 Codex-local。原型 `work/mobile-product-27/prototype/Negus.html` 共 67494 字节。artifact_record 成果 `7bca2ebb-44c3-4974-9fe1-29231f76f1fd`，artifact_open、artifact_list 与网页成果接口读回一致。隔离群消息 `77b3b322-7d89-42aa-b24b-dbb43403c56a` 用 room_messages 核对。执行跟踪器输入完成事件，历史解析后 message_get 按 `codex:t1:i1` 核对文件卡。原报告 web_output_create 调用 `01e580ed-8b2a-4e6f-bb01-b852b9c21e1f` 产出 index.html 和 result.pdf。
- Chrome 390 × 844 触摸模式，在隔离页面挂载实际 ContentRenderer，点击下载与原件逐字节相同，点击“公网查看”进入“群聊”再打开“春日企划组”。浏览器将固定域名请求转到本机隔离服务。验证父页面、存储、Cookie、接口访问受阻，过期、附加路径和媒体编号访问返回 404，重读不续期。类型检查通过。
- 本轮未重启、未发布。隔离验证未覆盖线上公网线路、各类助手真实生成与完整线上消息页。发布后从各入口新交付并用公网手机按相同操作复核。用户体验评价待实际反馈。

- 2026-12-27 feishu-my5jd2vk 已上线。线上 MCP 登记测试成果 187a3cd6-0874-4ae8-a4ee-7c89fb4ee7b8 后读回同一公网地址，390 宽浏览器点击运行后按钮文字变为 123。各助手真实新消息交付未逐一实测。
