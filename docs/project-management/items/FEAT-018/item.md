---
id: FEAT-018
type: feature
title: Codex 原生 Goal 目标模式入口
category: platform
priority: P1
status: handoff_pending
updated_at: 2026-09-26 01:17 +08:00
source: docs/negus-knowledge/features/feature-records/FEAT-018-system-goal-orchestration.md
related: [FEAT-001, FEAT-002, FEAT-005, FEAT-017]
owner: platform_runtime
product_base_commit: 081787798e211a5b2399d61e8a305261a7594b12
product_commit: pending
docs_commit: pending
audited_product_commit: pending
sync_status: local_uncommitted
next_action: 用户体验验收；保留未验证边界，不宣称所有细节完全一致
last_user_visible_change: 单聊直接设置原生目标，输入框上方同步六种状态、计时与控制，打开对话不询问恢复，保留手动恢复和完成清理
---

# Codex 原生 Goal 目标模式入口

## 当前交付

以 [FEAT-018](../../../negus-knowledge/features/feature-records/FEAT-018-system-goal-orchestration.md) 为唯一完整来源。单聊直接调用原生目标并同步状态，定向回归及独立真实浏览器链路通过。正式服务安全重启及真实 HTTP/SSE 验收已通过；富文本与回复达成提示已验证。严格体验未验证边界见功能档案；未提交。

2026-11-24：用户反馈“现在目标关闭不了”。清除和更新按操作对应的线程取会话身份；后台线程保留自身事件绑定。冷开员工目标直接清除的 Chrome 回归通过。

<a id="goal-set-feedback-01"></a>

## 对话框 → 发送 /goal 设置目标

**2026-11-29 当前定义与发布状态：** 错误位置统一按[系统提示需求表](../FEAT-001/对话框—系统提示.md)，不在气泡正文显示；下方 11-27 的“待确认”和气泡小字调查保留为当时记录。该展示修改已发布，未新增线上界面验收。

- **序号：** GOAL-SET-FEEDBACK-01（FEAT-018 既有 Goal 设置的反馈补充）。
- **功能入口：** 普通单聊或员工主对话输入“/goal 目标”或带附件的 /goal，点“发送”／回车；有现行目标时通过替换确认。
- **前端文件：** [ConversationComposer.tsx:234–242、298–318、334–341](../../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L234)、[ChatWorkspace.tsx:162](../../../../ui-feishu/src/components/ChatWorkspace.tsx#L162)、[GoalControl.tsx:34、46–53、74–80](../../../../ui-feishu/shared/features/goals/components/GoalControl.tsx#L34)。
- **用户原话：** 本次使用 [CHAT-BUBBLE-01 的源码核查澄清](../FEAT-001/对话消息气泡内的状态提示.md#bubble-source-audit)；既有 FEAT-018 原条目未记 /goal 创建的逐字原话，沿上方功能档案。
- **原话日期：** 2026-11-27 本轮；既有创建约定来源见上方档案。
- **产品预期体验：** 设置目标走同一线程的原生 Goal；替换须确认，取消保留草稿。按现有气泡定义约束提示文字，替代提示位置待确认。
- **产品逻辑流程：** 提交目标而非发送普通消息；由目标服务器确认，失败保留可重试草稿，目标编辑和状态切换使用原控件。
- **涉及文件：** [useProjectConversations.ts:224–273、893–894](../../../../ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts#L224)、[useThreadGoal.ts:50–77](../../../../ui-feishu/shared/features/goals/hooks/useThreadGoal.ts#L50)、[goalApi.ts:5–16](../../../../ui-feishu/shared/features/goals/data/goalApi.ts#L5)、[conversation-interaction-routes.mjs:78–130](../../../../windows/server/routes/conversation-interaction-routes.mjs#L78)。
- **最后代码更新日期：** 2026-11-27，`39f0f61d` 的 `useThreadGoal` 接线；本轮仅补证据。
- **助手检查代码评价：** 2026-11-27，“目标设置未确认”源码可生效；底层接口原文通常走 Goal 控件，而固定句才进入目标消息的 `deliveryError`。
- **用户体验评价：** 2026-11-27，本轮无该句的用户线上体验反馈；上方 11 月 24 日记录是清除目标，不能证明创建失败显示。

**从控件到小字。** `submit` 启用且无引用、非编辑才识别 /goal；替换未确认、裸命令没有现有目标提前退出。裸命令恢复走目标状态操作，不新建 /goal 气泡；目标编辑调用 `setGoal(..., false)`，也没有消息。设新目标 [setGoal:247–273](../../../../ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts#L247) 先等实际线程及上下文，若已切线程或模型准备失败，在创建消息前返回／记会话错误。成功越过准备后，添加本地目标消息，走 `goalApi.set`；普通 [setGoal:848–859](../../../../windows/server/app-server-conversation-store.mjs#L848) 与员工 [goalRequest:1283–1297](../../../../windows/server/employee-runtime-service.mjs#L1283) 调原生 `thread/goal/set`。附件在 Goal 路由先解析，原生请求失败、附件消失、目标参数拒绝或传输失败都可让 `useThreadGoal.update` 捕获并返回 null，同时保留底层原文给 Goal 控件。成功 HTTP 无 goal 也返回空；忙／无线程直接返回 null（控件通常已挡住）。null 且已创建目标消息才在 [264](../../../../ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts#L264) 直接写 `failed` 与固定句，绕过 `deliveryPatch` 的占用分类，由原消息的 [共用气泡条件](../FEAT-001/对话消息气泡内的状态提示.md#bubble-render-gates) 决定显示。原生成功由路由登记目标消息、发布事件；成功接受不构成该失败子项。传输异常后的目标真实状态取决于服务器，该句只表明这次前端未确认。
