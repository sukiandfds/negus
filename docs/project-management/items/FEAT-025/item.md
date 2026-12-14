---
id: FEAT-025
type: feature
title: 对外助手接口（Muse · 00）
category: development
priority: P0
status: implementation_in_progress
updated_at: 2026-12-15
source: 本次 Negus 对话，2026-11-24
related: [FEAT-001, FEAT-002, FEAT-017, FEAT-020]
---

# 对外助手接口（Muse · 00）

## 用户原话

> 让外部 AI 助手（第一个是 Muse，代号 00）能接入并使用 negus 的全部业务功能，代替我操作 negus 做项目。外部助手干活的全过程要在 negus 里可视化，全部记录和产出按项目沉淀在 negus 中。

<a id="ai-parity"></a>

### 全部功能共用业务代码与 MCP 验收（2026-12-13）

<a id="no-operation-tiers"></a>

**2026-12-14 · 开发阶段取消助手操作权限分档。** 00 在原接入复测派工后，用户在技术研发对话中更正：

> ？我之前就说了，现在开发阶段不要设置任何权限！！！意思是不要有任何阻碍！不要有权限区分！
>
> 就不应该有分权限的代码！

当前开发阶段，此决定替代 11 月 24 日按派活档和修复档划分操作的规则，以及 12 月 14 日保留旧档、由本人升档后再派活的做法。保留历史原话。设置中删除操作权限选择，通用 MCP、后台执行和网页业务全程不按「原有权限」「只读」「派活」「修复」区分能力。既有接入无需改设置或换链接。身份核验、接入撤销、项目归属、操作记录和本人确认事项按原定义执行。

验收从旧接入直接调用 `task_create`，核对启动、执行结果、真实署名及网页同一条任务。其他已接入助手使用相同业务代码，验证同项目同一操作不再取决于历史档位。涉及 `ExternalAssistant.tsx`、`windows/server/external-assistant/` 及后台运行与回传入口。

**2026-12-14 · 本轮两单开发规范更正。** 用户明确“上一条提醒以这条为准”，以下原话替代同轮上一份七条提醒，沿用原单发布审批约定。

> 1. 所有功能尽可能共用代码逻辑，不要屎山代码。
> 2. 每个文件尽量 500 行以内。
> 3. 所有业务代码，用户使用和 MCP 必须共用同一套代码逻辑，不许两套实现。MCP 验收通过，即证实用户使用也没问题——验收就按这个标准做。
>
> 当前两单（对比专题页、MCP 授权修复）都按此执行。尤其 MCP 授权修复：授权判断走共用逻辑，不要给 MCP 单独写一套。

本次 Codex 对话，用户后续原话：

> 不只是这个功能，所有的mcp入口都要和真实用户使用的业务代码要同步啊！
>
> 不只是联网助手，所有助手都是要行为一致！！！理解了吗？？？
>
> 以后开发新功能，就是需求定义——开发业务代码——助手通过mcp测试——上线——用户通过实际用户入口使用，明白吗？？？？

**有效决定**　按[项目首要规则](../../../../AGENTS.md)交付全部现有和新增功能。网页和 MCP 直接调用同一个业务函数，所有助手共用这一入口。替代按本机、联网或助手类型分别维护业务流程的做法。每项需求写明用户入口、对应 MCP 操作、共用函数与可见结果。助手通过 MCP 执行并读回最终结果，核对真实署名、操作记录和网页所用数据，验收通过后上线。

**2026-12-14 · 所有助手共用唯一 MCP。** 用户原话：“所有 ai 助手，只能调用一份 mcp。只有一份 mcp 给 ai 助手调用。这份 mcp 包含 negus 所有功能。以后只维护这一份 mcp。” 随后明确：“negus 助手单独的 mcp 删掉，直接改为使用所有 ai 助手的通用 mcp。”并要求“以后 negus 每增加一个新功能，通用 mcp 中可调用的功能就多一个”。本条补充 12 月 13 日的共用业务决定，并替代为 Negus 助手保留独立工具入口的做法；各操作的身份、权限和本人确认流程继续有效。

**2026-12-15 · MCP 工具按领域分组并通过共享注册层派发。** 用户提出当前通用 MCP 工具过多并要求继续精简。原业务回调、网页入口、身份核验、项目范围、本人确认、回执和审计保持原样；25 个分组工具承载 162 个原有动作，另外 25 个工具保持独立，代码中的 `tools/list` 从 187 变为 50（排除 Dot、群聊和插件后，核心活跃工具从 167 变为 30）。调用由旧工具名改为 `tool=<分组名>` 加必填 `action=<原工具名>`，原参数条件保留；`owner_action_request` 的本人操作参数改为 `ownerAction`。历史上文中的 `owner_action_request`、`approval_list` 等名称现为 `approval` 工具的 action。分组定义位于 `windows/server/external-assistant/mcp-groups/*.json`，共享派发位于 `windows/server/external-assistant/mcp-tool-groups.mjs`。代码和导航静态检查通过；当前运行服务未重启，仍列出 187 个旧工具，下一次发布后须重新核对 50 个工具及实际业务结果。

**接入与验收。** 网页原控件仍调用共用业务函数；所有助手从 `windows/server/external-assistant/tools.mjs` 注册的同一目录调用。后台启动、恢复及派工来源配置分别核对 `windows/server/tasks/employee-task-extension.mjs`、`windows/server/tasks/task-thread.mjs`、`windows/server/execution/app-server-client.mjs` 和群任务入口。先迁移并验证旧入口承载的操作，再移除专用 MCP。至少从 Negus 后台和一名独立 AI 助手实调同一工具到业务结束，在原网页确认结果、真实署名与权限拒绝。往后新增的每项网页业务操作均同步进入通用 MCP 并通过同一验收标准。

**2026-12-13 · 本机精简版 · 本次 Codex 对话。** 用户原话：

> 1.negus如果有一个用户可以使用的功能，那么mcp也应该提供这个功能。我说的是所有的功能。
> 2.当外部助手通过mcp来调用这个功能时，前端也会根据ai助手使用功能的情况，真实写入数据。让用户看到。
> 3.助手调用mcp，可能路径和用户使用有差异。比如一个功能，用户可能要进入3级菜单才能选择。但是助手应该不需要进入三级菜单就能完成。但是最终的结果应该是一模一样的。
> 4.无论是助手还是用户创建的对话，都要有明确的归属。意思是，谁发的消息，这条消息就显示谁的名字。这是mcp的逻辑。如果助手是通过电脑操控——在输入框内打字的话，这样的路径应该是变成用户操作模拟。显示用户的名字，也就是正常显示。

同日澄清：“助手可发起请求并查结果，敏感步骤由本人在 Negus 确认”。替代 11 月 24 日对这三类操作连请求入口也排除的理解。审批决定、接入令牌发放撤销、凭证查看修改仍由本人在界面完成。通过 `owner_action_request` 发起，按 `approval_list(id)` 查本人反馈。本人标记完成与审批后自动执行成功分开显示。每次有效调用按 [FEAT-026](../FEAT-026/item.md) 记录。

验收以用户能从对应功能读回结果为准。网页操作与 MCP 共享业务对象、权限范围和持久化。精简版工作台布局与偏好纳入范围，替代旧清单第 132 项的设备本地限定。12 月 8 日的单附件参数继续可用，附件规格统一至网页每次 6 件、每件 20 MiB。前端入口为 `FeishuApp.tsx`、`ChatWorkspace.tsx`、`ConversationRows.tsx`、`ExternalAssistant.tsx` 和各业务面板。后端入口为 `windows/server/external-assistant/tools.mjs` 及各功能模块。

**2026-12-13 · 同一对话后续澄清，消息 → 后台 → 点开派工。** 用户原话：“这个东西出现在我的消息列表里，点开来却不是一个消息对话！！！”“mcp和用户的操作的结果是一致的！！！！用户现在怎么可能会有这个弹窗！”“任务弹窗这个功能我从来没有要做过！！！！”

消息列表中的派工与其他后台会话共用正常对话入口、消息和输入框。替代下文将无线程任务单独放入列表并弹出任务详情的实现。旧记录也要有真实对话，原链接进入同一线程。验收从消息列表打开，核对派发人、执行人、原文与回复，用户继续发言后重开仍在同一对话。涉及精简版 `windows/server/tasks/employee-task-extension.mjs`、`windows/server/external-assistant/messages.mjs` 和上述前端入口。

**2026-12-02 · 全产品共用要求（更新人：产品分析）。** 用户原话：“我的要求是，用户能做的，外部助手都要能做，所有功能都要有 ai 调用和 接入的接口”。适用于现有及新增功能、所有获相应授权的外部助手。逐功能核对用户操作、对应可调用接口及最终结果；读写复用相同业务规则、状态与反馈，沿用各操作已有权限及审批。已有接口验证后复用，缺项记回所属功能需求表。此项是覆盖目标，不表示所有接口已经接通。

>
> 以下三样永远不许做成接口工具，只能我本人在界面操作：批准/驳回审批项、发放与撤销接入令牌、凭证的查看与修改。
>
> 每批接入完成后，由 00 通过接口真实调用本批工具完成一个真实任务（不是演示数据），并在我能在界面上看到全过程、记录完整沉淀后，该批才算完成。全部批次完成后做一次总验收：00 仅通过接口、不借助其他通道，独立用 negus 完成一个完整项目任务。

## 后续澄清

> 清单确认，整体通过。开发前先落实三处修正：
> 1. 停止权分档修正：turn_interrupt 与 task_stop 区分作用域——外部助手自己发起的任务/轮次，停止权归派活档，随第二批开放；他人（真人或员工自主）发起的仍归修复档。清单里把这两项拆成两种作用域分别标注。
> 2. 定时任务空缺要明确结论：schedule 目前只有只读。给我一个明确答复：后续批次补 automation 的创建/修改工具，还是该能力确定不通过接口开放、定期任务另行触发。写进清单的差距一节，不要留空。
> 3. 小修正：public_source_read 会产生项目活动记录，性质改为"只读（附带活动记录）"；其余小问题（全局搜索、烧额度工具的预算）记录在案，第一期不处理。
>
> 修正完清单后，按批次计划开工第一批：先做本人界面的令牌管理、项目授权、审批等待与外部助手活动入口，再开放第一批只读工具。每批的验收按清单里定的标准执行，验收证据按清单末尾的格式交。

本人身份方案选择原话：“1”。对应选项为“绑定本人的 Negus 账号，手机和电脑均可管理”。

<a id="local-mcp"></a>

**2026-12-13 · 本机精简版 · 来源为本次 Codex 对话。** 用户原话：“那你赶紧修改negus的代码让你能在本机通过mcp来调用啊？”“不要用电脑操控！”“我在negus里看不到你派发的任务”“给我链接”。截图入口是消息 → 后台。用户明确本机 Codex 可以直接通过 MCP 验收，替代了本机也要先发放网络接入链接的理解。网络助手仍按原授权管理。按任务编号查看本机派活，任务没有对话线程时也要在后台、任务页可见，能直达派发人、执行人、状态和结果。精简版涉及 `scripts/negus-mcp.mjs`、`windows/server/external-assistant/local.mjs`、`ui-feishu/src/FeishuApp.tsx` 和 `ui-feishu/src/components/AssistantTasks.tsx`。

## 具体内容

[已确认功能清单及批次](../../对外助手接口-功能清单.md)。沿用三栏布局、原会话存储与画像注入。00 使用独立可撤销凭证，按服务端确定的身份和项目范围读取或代派。不可逆动作必须先由本人审批。定时任务由原调度器触发，接口不开放创建或修改。

## 预计效果

本人能在设置查看 00 的接入与授权，按项目回看调用、员工执行、结果与待审批事项。第二批再开放派活及本人明确的停止作用域。生产启用、Muse 真实调用和全项目验收分开登记。

## 收尾清单 · 2026-11-25

来源：当前 Negus 技术交接对话。Honcho 已定分工，00 以产品经理和运营角色通过 Negus 管理 Negus 迭代。以下两项是履职所需，**已确认登记，本轮不实施**。

- [ ] **读取和切换已有对话的模型**（关联功能清单第 27 项）。

  > 00 通过接口要能读到任一授权对话当前使用的模型，并能切换已有对话的模型（现在只有新建对话能选模型）。

  **2026-12-02 澄清，更新人：产品分析。** 用户原话：“不只是这个助手。其他所有外部助手都要能做到。和用户切换模型能不能共用相关代码和逻辑？最大共用代码。让技术去开发吧。”00 是首个实例，所有获授权外部助手适用，不扩大原权限。读写对话选择、保存及下一轮生效最大限度复用用户入口；用两个独立外部身份与用户入口交叉读写，核对越权拒绝、历史与全局默认不变。

  验收：00 读取一段已有授权对话的模型，切换并重读确认；下一轮使用所选模型，仍可从原对话查看历史和回复。授权范围外的读取和修改都应拒绝，不改变全局默认配置。

- [ ] **执行失败持久化，接口可读**（关联功能清单第 2、8 项）。

**2026-12-02 · 更新人：产品分析。** 用户原话：“外部助手要能看到我们的系统提示。我们用户也是通过这个渠道来了解为什么报错的。一样尽量共用。”所有获授权外部助手通过对话消息接口读取该对话用户可见的系统提示，最大限度复用[时间线现行定义](../FEAT-001/对话框—系统提示.md)和数据来源；不另造错误文案。范围不含内部提示词、后台日志或凭证。失败关联原提交，对照界面和接口验收，刷新、重启后仍可读，不重复。

**实现与验收更新 · 2026-12-02。** `windows/server/external-assistant/tools.mjs` 的 `message_list` 直接复用执行失败记录的 `reason`，返回 `systemNotice`、`error` 和结构化 `failure`，与界面 `ExecutionNotice` 使用同一用户可见文案。`windows/server/model-execution-records.mjs` 继续负责分配轮次前落盘、脱敏、去重和后续成功保留。验收覆盖隔离 402、原提交关联、刷新与重启读取、排队/运行中/失败区分、后续成功不覆盖、授权范围外拒绝，以及凭证不出现在界面和接口。

**涉及文件与验收入口 · 2026-12-02。** 后端接口见 `windows/server/external-assistant/tools.mjs`，失败持久化见 `windows/server/model-execution-records.mjs`，界面系统提示沿用 `ui-feishu/shared/features/execution/components/ExecutionTimeline.tsx` 与 `ui-feishu/shared/features/conversations/components/ConversationView.tsx`。`message_list` 现返回同源 `systemNotices`，并在原提交上投影模型切换的“已切换至/模型切换失败”。SYS-03 重启中断和 SYS-04 无默认模型复用执行状态标题或明细，按界面同一来源去重。定向验证见 `windows/tests/model-workflow.test.mjs` 与 `windows/tests/external-assistant.test.mjs`，包含真实 `/api/session` 与 `message_list` 对照、两个授权项目范围和越权拒绝；SYS-03/SYS-04 使用隔离状态夹具，未重复 402。

**最后缺项补齐 · 2026-12-02。** `ui-feishu/shared/features/conversations/model/providerSwitchText.js` 作为模型切换文案唯一来源，界面和 `message_list` 共用“正在切换至 <模型>…”、“已切换至 <模型>”、“模型切换失败”。已用真实模型切换入口与接口来源核对同阶段文案，未重复执行切换失败场景。`windows/server/external-assistant/access.mjs` 当前固定 actor 为 00 且每个项目根目录只有一份 active credential，现有模型切换授权沿同一 `access.authorize` 和项目授权入口复用。真正两种独立外部助手身份需要多助手凭证管理能力，本项不修改线上凭证、不伪造身份，依赖最小方案是将凭证记录改为按 assistantId 分组并让授权、审计、撤权携带该身份后再做双身份验收。

**浏览器实际入口验收 · 2026-12-02。** `ui-feishu/validation/direct-handoff-browser.test.mjs` 使用隔离项目和真实输入框、配置选择及发送控件，普通对话与员工主对话均通过。切换进行中页面显示“正在切换至 fixture-b…”，`message_list.systemNotices` 同步返回同文且提交不重复；切换完成页面显示“已切换至 fixture-b”，`message_list.systemNotices` 返回同文并保持单条提交。为让瞬时状态可读，`message_list` 复用会话路由已有切换状态和当前执行选择，仅补状态投影，没有改变切换行为。命令使用已安装 Chrome 路径，未发布。

  > 现状实例：风控质量主对话使用 DeepSeek-Flash，该渠道余额不足，执行直接返回 402 Insufficient Balance。这个失败在界面上只短暂显示、过一会就消失，不写入会话记录；接口 message_list 里完全看不到，00 只能看到消息发出后永远没有回复，无法区分「还在执行」和「已经失败」。要求：执行失败要作为持久状态记录在会话中（含失败原因），并能通过接口读到。

  验收：用隔离的 402 响应复现员工主对话故障。即使执行失败发生在分配轮次编号之前，也要关联到原提交；界面刷新、服务重启后仍可查到失败及原因。00 通过 `message_list` 读取时应能将该条失败与原消息对应，和排队、运行中明确区分；失败原因不含凭证。后续成功发送不得覆盖这条失败记录。

### 2026-11-29 · 会话中的外部派活栏

用户原话（本次对话，指截图红框）：“这一部分无论是前端和后端的逻辑都要删掉。”替代 11 月 24 日在来源会话展开派活结果的决定：单聊不展示此栏，会话接口不查询、回传旧派活记录或用它计算版本。设置中的项目活动、派活工具和历史账本保留。

### 问题清单 15：00 从接口向授权对话交付文件（2026-12-08）
用户原话：“网页能传图进对话，接口不能”“同一 submissionId 重复提交不重复落盘”。沿用 message_submit，按 project、thread、submissionId 指定发送位置；text 可省略，attachment 包含 name、mimeType、base64，一次一个文件，原始大小最多 4 MiB。accepted 回执的 file 是 file_read 的编号；按 next 游标读至 null。活动按回执 callId 在 external_activity_list 查询。网页消息署名 00，沿用原附件显示。项目未授权、对话不属该项目均拒绝；同号换内容拒绝。数据写入现有附件库和外部提交账本，不修改对话存储格式。不发布，待 Honcho 确认。

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** 本机列出 187 个工具，实测对话、附件、模型、队列、归档、成果及项目读取。普通对话同根多项目曾返回空目录及 403。独立审查的生产员工来源有一个项目，76 次只读调用，[具名阶段提交](../FEAT-002/员工派工与回传.md#qa-1214)被拒，[员工项目日历](../FEAT-026/item.md#qa-1214)隐藏了范围原因。隔离旧接入读回任务终态与网页路由署名，跨项目转发确认前无正文、确认后可读，撤销后拒绝。生产旧 00 原链接、原项目与普通来源仍待双入口验收。
- **后续代码审核：** M0 任务写入限制调整、M1 同根项目解析、M13a 授权逻辑迁至 windows/server/tasks/employee-task-access.mjs、M12 回执状态解析共用（保留 SQLite 回退）已通过代码审核，生产原入口待复验。
- **涉及文件：** windows/server/external-assistant/{tools,access,runtime-mcp,local,mcp-http,routes,conversation-tools,history-tools,messages,model-tools,system-tools,workspace-tools,project-tools,room-tools,task-commands,task-queries,file-tools,output-tools,approval-tools,desktop-tools}.mjs；windows/server/connections/connection-tools.mjs；windows/server/tasks/employee-task-extension.mjs；scripts/negus-mcp.mjs；生产快照的 tools、handoff-tools、employee-task-extension 与工作区对应文件一致；网页/MCP/领域函数逐条见链路表。只按项目授权与现行本人确认，不恢复旧操作档位；windows/server/external-assistant/handoff-tools.mjs、windows/server/conversations/submission-store.mjs、windows/server/{conversations/routes/conversation-history-routes,tasks/task-routes,project-status/routes}.mjs。
- **共用与差异：** 多数工具经 invoke() 共用网页路由。项目授权和本人确认沿用原规则。目录排序、外部回执与原生提交曾分别处理，隔离收发未复现终态分裂。电脑及 Cloudflare 另有运行身份要求。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
- **底稿：** [首批调用](../../../../work/quality-audit-20261214/首批-MCP.json) · [只读扩展](../../../../work/quality-audit-20261214/第二批-MCP只读.json) · [真实员工编号及续页](../../../../work/quality-audit-20261214/第二批-对象续读.json) · [实测日志](../../../../work/quality-audit-20261214/隔离-MCP可撤回及确认.log) · [生产调用索引.tsv](../../../../work/quality-audit-20261214/生产调用索引.tsv) · [MCP逐项状态.tsv](../../../../work/quality-audit-20261214/MCP逐项状态.tsv) · [网页-MCP-共用链路.tsv](../../../../work/quality-audit-20261214/网页-MCP-共用链路.tsv)
