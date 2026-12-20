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

## 2026-12-20 达成提示与历史

沿用用户手动关闭达成提示的定义。执行事件记录目标达成轮次及最终回复编号，网页按编号定位。自动清理原生目标时保留达成记录，手动关闭或替换目标后清除。历史目标气泡保留提交时的内容。涉及 execution/state、execution-tracker、会话读取与目标路由、useThreadGoal 和 completedGoal。源码交接，另行审查与验收。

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

<a id="goal-auto-turn"></a>

## 员工对话 → 目标自动续跑时查看进度、追加消息和查看达成状态

**2026-12-12 后续澄清（当前有效）：** 补充以下共用规则，保留此前的运行状态和目标达成定义。

- **用户原话：** “1.和普通对话保持一致。 这里一致的意思是，未来如果普通对话改成排队，这边要跟着一起变。2. 和 codex 保持一致体验。应该是不自动关闭。3.其他问题，依然是按照我的要求 和 codex 原版体验接近，最小代码修改，和最多代码共用，方便后期维护。”
- **追加消息：** 目标模式与[普通对话](../FEAT-001/发送与历史的失败提示.md)共用发送入口和策略。运行中当前默认插入；将来普通对话改为排队，目标模式随之改变。验收时对照相同运行状态下的按钮、实际投递时机和消息回显，不把插入写成目标模式的固定规则。
- **达成提示：** 以原生 Codex 体验为准，按本页保留“已达成目标”、由用户手动关闭验收。核对目标达成、最后回复结束和点击关闭三个时点；后台清理已完成目标与关闭页面提示是两个动作。
- **维护约束：** 以用户明确要求为准，其余体验尽量贴近原生 Codex。优先复用普通对话的运行状态、进度反馈和发送逻辑，最小范围修改，不另建目标模式专用流程。

- **用户原话（2026-12-12）：** “我不知道我的目标模式，助手是否还在工作生效。”「摘要也没有显示“助手正在运行”」“顶部也是”“看起来是刚才已经达成目标了，但是我的目标的状态没有更新”。
- **有效定义：** 补充自动续跑场景，沿用[列表摘要表示当前轮次活动](../FEAT-001/消息列表运行绿点.md)和原生目标状态定义，不替代旧决定。原生 Codex 自动开始下一轮时，列表摘要、对话顶部和输入框应反映正在执行；进度消息、追加指令与最终回复归入对应轮次。原生确认目标达成时，目标栏显示“已达成目标”并停止计时；若助手仍在写最终回复，运行提示保留到该轮结束。
- **用户体验评价（2026-12-12）：** 用户观察到摘要、顶部缺少运行提示，并反馈目标达成后目标栏仍未更新。02:27:05 的截图早于达成时间，仅作运行中界面的依据。
- **助手检查评价（2026-12-12）：** 02:25:23 原生自动续跑；隔离回放复现员工状态仍为空闲，自动轮次的开始和增量进度被过滤。02:27:56 原生确认达成；02:28:25 用户追加的“？”进入同一轮，02:29:10 才结束并留下最终回复。本例消息送达；隔离回放也转发了目标完成事件，手机当时收到和展示该事件的环节待核验。
- **涉及文件：** [员工运行事件与追加发送](../../../../windows/server/employee-runtime-service.mjs)、[摘要与顶部文案](../../../../ui-feishu/src/presentation.ts)、[输入框](../../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx)、[目标状态同步](../../../../ui-feishu/shared/features/goals/hooks/useThreadGoal.ts)、[目标栏](../../../../ui-feishu/shared/features/goals/components/GoalControl.tsx)。
- **验收路径：** 在员工对话让目标自动续跑，不手动发消息触发下一轮；对照列表摘要、顶部、输入框和实际进度，追加一句并核对原生接收、页面回显和最终答复；手机保持页面打开，分别在原生目标达成、轮次结束两个时点核对目标栏与运行提示。
- **2026-12-12 研发与质审：** 自动轮次复用执行跟踪与普通追加发送，排除已结束轮次；前端保留实时达成结果，清理后手动关闭。6 项定向测试及类型检查通过，Astra 6.3 独立复核后端回放、390px Chrome 隔离控件及新目标隔离。受控作业 1797019022383-6410 已发布 1797018953386-45a0b2dc，核对运行后端及前端资源一致，健康检查通过。用户体验评价：待原手机实操反馈。
- **用户体验评价（2026-12-12，运营管理手机截图）：** “没有效果”“快速修复”。10:53:34 目标自动续跑，10:53:40 服务重启中断；10:55:59 仍显示“进行中的目标”和停止按钮，10:56:07 原生目标记录暂停。补充中断场景，保留正常轮次间暂停能力及已有重启提示。
- **助手检查评价（2026-12-12）：** 390px Chrome 隔离输入框复现旧目标仍显示停止按钮；修正后重启中断时旧目标显示停滞并冻结计时，原生暂停、恢复、正常轮次间停止和达成提示按各自状态显示。定向浏览器测试及类型检查通过。复盘 GOAL-20261212-02。
- **用户体验评价（2026-12-12，风控质量，GOAL-20261212-03）：** “还是有问题”“1.我应该没有切换模型 2.为什么会误以为我切换模型 3.codex 原版对于相关情况怎么处理的？”用户在解释修正方案后要求“快速修复”。11:09:23、11:09:35 追加均被相同的待应用配置拦截。补充既有共用发送规则：相同模型、渠道、推理档位不重复暂存；插入沿用当前轮次，保留真正的待切换设置供下一次空闲发送。
- **助手检查评价（2026-12-12）：** 上次重启显示修复已发布 feishu-mxju9qza。此次旧版复现重复暂存及 409；修正员工共用发送后 4 项定向测试通过。390px Chrome 真输入框连接隔离员工运行服务、模拟原生端，点击“插入发送”后同轮收到文本、回执 steered、草稿清空，下一次空闲发送应用新选择。待独立验收和后端发布。

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** 本机及生产员工会话 goal_get 为空，本机 goal_set 返回通用失败（83fe4dac…）。隔离环境有效目标写入有回执。待从原输入框核对自动回复、运行中追加、重启续跑和手动清除。
- **后续代码审核：** M2 目标失败原因透传已通过代码审核，生产原入口待复验。
- **涉及文件：** windows/server/goals/thread-goal-objective.mjs；windows/server/conversations/routes/conversation-interaction-routes.mjs；windows/server/external-assistant/{conversation-tools,approval-tools}.mjs；ui-feishu/shared/features/goals/*；windows/server/employees/employee-runtime-service.mjs；网页 conversations/hooks/useProjectConversations.ts 与共用目标控件；MCP external-assistant/conversation-tools.mjs 的 goal_get/goal_set；共用 conversations/routes/conversation-settings-routes.mjs 与项目目标状态存储。
- **共用与差异：** MCP goal_get/set/clear_request 调同一 /api/session/goal 路由。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
- **底稿：** [第二批-MCP只读.json](../../../../work/quality-audit-20261214/第二批-MCP只读.json) · [专项逐项验收.tsv](../../../../work/quality-audit-20261214/专项逐项验收.tsv)
