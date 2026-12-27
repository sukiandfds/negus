---
id: FEAT-009
type: feature
title: 原开发电脑远程运行、开发与应急恢复
category: development
priority: P5
status: in_progress
updated_at: 2026-12-12 17:38 +08:00
updated_by_type: employee
updated_by_id: 产品分析
source: docs/negus-knowledge/features/feature-records/FEAT-009-remote-development-host.md
related: [FEAT-001, FEAT-006]
---

# 原开发电脑远程运行、开发与应急恢复

## 用户原话

2026-09-30 原话：

> 我需要一个 mac 或者 codex 上的定时检查 negus 的项目，如果发现不在了就进行重启。因此还需要一个重启脚本，需要时用脚本重启，避免 negus 因为重启把自己弄断了。请你理解我的意思，先弄个脚本，就是有完整的检查，启动，恢复机制的脚本。有时我远程操控 negus 更新功能也需要我和 negus 对话后，让 negus 运行重启脚本。区分好前后端。分别有重启脚本。

更早的原始对话未保存，不倒推补写。

## 助手初步理解

Mac 独立检查退出并恢复；前端只发布页面，后端等当前任务收口，由外部 Worker 重启并验证。

## 简短摘要

让项目服务在原开发电脑上可远程检查、启动和应急恢复。

## 具体内容

使用场景：用户在外部网络使用项目时，本机服务停止或需要继续开发。

当前体验：Mac 正常部署启动已接入自动安装每 3 小时检查；脚本及用户级定时检查已完成，旧后端尚未加载安全收口接口，正式重启体验待验证。

交互变化：沿用命令入口，不增加页面；脚本输出 scheduled 与最终结果分开。

## 预计效果

用户能知道电脑、项目服务和 Codex 任务分别是否正常；项目服务异常时有明确的恢复路径。

## 关联条目

`FEAT-001`、`FEAT-006`

## 当前状态

受控重启、前端发布、三次启动失败回退、定时检查和恢复脚本已经用于当前运行环境；本次拉取后的新版成功启动。全新克隆缺少提示词导致启动失败的问题已修复。仍待确认的是没有任何可用 `deepseek-flash` 渠道时应严格停止，还是降级启动以便进入设置修复。

## 当前证据

- `docs/negus-knowledge/features/feature-records/FEAT-009-remote-development-host.md`


## 2026-11-11 待确认：模型配置缺失时的启动行为

当前没有任何已配置渠道支持 `deepseek-flash` 时，后端在启动阶段直接退出，此时设置页也无法打开。需要用户确认：

- 降级启动并允许进入设置页修复渠道；
- 保持严格停止，由外部维护流程明确报错。

这是开放问题，当前代码和现有“不得回退其他模型”决定下仍是严格停止。

<a id="web-update-01"></a>

### WEB-UPDATE-01 · 已打开的网页切换新版

- 序号／入口：WEB-UPDATE-01；已打开的 Negus 聊天网页。
- 用户原话／日期：“之前讨论的‘空闲时自动刷新’请你实施吧。”（2026-11-27）
- 预期体验：有新版时，空闲自动回到原地址；有草稿、附件、正在看历史或等回复时延后。仍可主动刷新。
- 流程：进入、切回、联网或服务重连检查网页版本；不定时查版本。版本未变不自动刷新。仅前端更新且始终不切页、不重连，要等下一次检查。
- 前端文件／相关代码：useAppUpdate.ts（检查、空闲判断、沿用快照和刷新）；useConversationEvents.ts（重连）；FeishuApp、两个 Composer 与 JumpToLatest 提供状态。后端沿用 /api/version。
- 最后代码更新／助手代码评价（2026-11-27）：浏览器定向验证：服务重连发现新版，有草稿时保留，清空后自动刷新回原线程地址。自动更新不清除已结束轮次的真实中断记录。
- 用户体验评价（2026-11-27）：旧版需手动刷新；新版待用户实际体验。

**2026-11-29 · 重启流程精简：** 仅前端更新走受控 rebuild；完整工作区含后端更新只走 restart，复用候选快照构建和发布，不先发布中间前端版本。保留首次回退基线、隔离预检、进程归属检查、健康检查和失败回退。修改维护指南与操作手册，未触发线上重启。

**2026-11-29 · 低风险更新的持续授权。** 用户原话：“前提是看一下后台有没有其他任务，就是后台安全的时候，没有别的任务在运行的时候，我就可以直接重启，不用每次都等我确认。”按完整待发布范围判断；纯前端无需重启，需重启时用 --when-idle。可能导致无法发送消息、夹带待审批更新或风险不明时不套用。沿用既有维护门禁，后台忙延后，不中断其他任务。

**2026-11-29 运行记录：** 空闲重启 1795960283385-7418 已安排，核查时工作进程仍在运行，尚无本次成功结果；上一次成功快照不可作为本次生效依据。

**2026-11-30 · 明确要求重启时允许撤销（历史定义，已被 2026-12-02 决定替代）。** 用户原话：“后台有任务，几秒之后会是进行重启。如果用户觉得需要停止的话，用户可以点击停止按钮，就是我们发送按钮这个部分直接停止了就好。”仅在明确要求重启且后台有任务时，在现有时间线系统提示一次，告知即将重启；沿用已有交接等待（目前 15 秒）。在开始停服务前，点输入框发送位置的停止按钮应撤销本次重启，后台原任务继续；不点则按计划重启，不二次确认。未替代 11-29 自动更新等空闲规则。现有 ConversationComposer 的停止入口针对当前任务，negus-supervisor 的延时交接独立运行，二者尚未接通。

**2026-12-14 · 删除脚本原地等待空闲。** 用户原话：“确认它在等服务空闲，删掉这一步”“把这个技能重新整理成最小逻辑和我汇报，我看看到底有多少狗屁逻辑”“列个流程图”。替代 11 月 29 日低风险更新的 `restart --when-idle` 执行方式。明确重启直接走受控交接；后台自动发布仍检查是否可安全切换，忙时结束本次尝试、保留原申请重试，不占着切换作业循环等待。

<a id="restart-resume"></a>

**2026-12-14 · 上线核对。** 重启作业 `1797185562120-39018` 已完成，首次启动成功，活动快照 `1797185553334-21e8ad02`，网页 `feishu-mxm5vmfg`。下述两项修复已随该版上线。重启前无运行中的员工后台任务，原任务恢复依据隔离验收。

**2026-12-02 · 用户明确指令重启：先记状态，重启后续办。** 用户原话：“我没有这个需求。更新需求，用户发布重启指令时，记录各任务状态。然后直接重启。然后重启完成后，上次中断的任务继续。需要区分用户中断还是重启导致的中断。以及重启后如何唤醒之前的任务。让技术出方案，然后让技术和风控讨论，确保最小代码改动，最多共用代码来实现。调研完成后更新需求表，根据需求表的涉及文件来改。”

替代 11-30 撤销等待方案。明确重启按上述顺序；11-29 自动更新等空闲的决定不变。验收：用户主动停止的任务不唤醒；因本次重启中断的任务恢复到原任务，完成后结果回原处且仅一次；已完成的不重跑。需论证快照与停止同时发生、重复恢复、已产生外部效果时如何防重。12 月 2 日仅更新定义。涉及文件见下方 12 月 12 日核对记录，实施范围由技术和风控复核。

**2026-12-14 · 修复停止与重启竞争。** 用户原话：“修复重启后，用户手动停止的任务会继续的问题。”沿用 12 月 2 日定义。网页停止按钮和通用 MCP `turn_interrupt` 共用会话停止入口：通知模型前写入停止记录，重启读回时保留用户停止原因；原会话也可停止刚转入恢复队列的原任务。隔离验收通过：MCP 发出停止后、模型回执前重开状态，停止原因仍是用户停止，未停止对照仍是服务重启；从网页共用接口停止恢复队列中的员工任务，重开账本后仍停止，同批对照已恢复运行。证据：`windows/tests/restart-user-stop.test.mjs`。待发布。

**2026-12-14 · 直接重启按当次任务记录恢复。** 用户澄清：“重启前—查看记录当前任务状态还在运行的任务—重启后—恢复这些任务，难道不应该是这个流程吗？”并要求“那你快修啊修完重启上线！”明确重启共用后台任务的原处续办账本，停服务前用当次维护编号保存正在运行且可核验的后台任务，启动健康后解除同一作业、在原任务和线程续办；前台忙不触发空闲等待。首次从旧门禁切换时，旧版仍依照自己的空闲条件接受保存；旧版拒绝时延用已授权的直接重启。隔离验证用有前台工作的 HTTP 门禁，重开实际任务账本后经 MCP `task_get` 读回同一任务编号、同一线程、新轮次和已完成结果；已完成的对照任务没有再启动。证据：`windows/tests/restart-running-tasks.test.mjs`。

**2026-12-19 · 重启自动续办不生成用户可见消息。** 用户原话：“怎么有一个继续？”“又误解我的意思？我之前说的重启后中断任务继续，你就给我这样做？”此前把“重启后中断任务继续”实现为向队列追加普通用户消息“继续”，导致主对话出现用户没有发送的气泡。沿用 12 月 2 日自动续办、用户停止优先和结果仅一次的决定：续办触发只作为内部恢复动作，不生成用户可见的“继续”消息；队列公开列表、实时事件、普通/员工会话历史及网页/MCP 读回统一隐藏 `restart:` 内部续办，用户本人输入的“继续”照常显示。重启中断状态继续沿用 [CHAT-SYSTEM-NOTICE-01](../FEAT-001/对话框—系统提示.md) 的 SYS-03。实现：`windows/server/execution/state.mjs`、`windows/server/conversations/conversation-input.mjs`、`windows/server/execution/execution-tracker.mjs`、`windows/server/employees/events.mjs`、`windows/server/employees/agent-conversation-store.mjs`、`windows/server/conversations/rollout-messages.mjs`、`windows/server/conversations/codex-thread-history.mjs`、`windows/server/follow-up-queue/follow-up-queue-service.mjs`；回归：`windows/tests/restart-continuation-hidden.test.mjs`。本轮仅本地修改与验证，未发布、未重启。

**2026-12-12 关联排查（技术研发对话 11:52）** 用户原话：“等什么等啊？”“每次都相互卡住”。沿用 12 月 2 日定义。已定位以下入口供技术与风控复核：

- 明确重启与空闲更新：[negus-supervisor.mjs](../../../../scripts/negus-supervisor.mjs)、[negus-service-common.mjs](../../../../scripts/negus-service-common.mjs)。核对发出指令的对话仍忙、已有空闲作业等待时的直接重启。
- 中断原因与任务续办：[execution-tracker.mjs](../../../../windows/server/execution-tracker.mjs)、[service.mjs](../../../../windows/server/background-tasks/service.mjs)、[task-kernel.mjs](../../../../ui-feishu/kernel/task-kernel.mjs)、[native-task-runtime.mjs](../../../../ui-feishu/kernel/native-task-runtime.mjs)。与[前台沟通、后台开发](../FEAT-002/员工派工与回传.md#handoff-06)共用任务记录和原处回传验收。逐项核对用户停止、排队、运行和已完成任务，重复恢复时核对结果条数。

<a id="auto-release-coordination"></a>

**2026-12-26 现行规则**　用户原话“什么年代的维护手册了？删掉”“要求独审的都有哪些部分？哪里来的？从源头都删掉”。替代下方历次强制独审要求。发布登记和重新核对均只校验原任务、授权范围、版本、文件、验收证据和待决事项。仅用户明确要求时另行派审。

### 2026-12-12 · 低风险小改自动发布与并发互等

- 更新人：产品分析。用户原话：“我赞成的，但是现在我们的问题就是自动化发布经常被各种任务卡住，希望你能记得我们这个问题，你只要看一下要怎么优化好。”
- 已确认快速流程：定义明确、低风险、无待选样式的小改，定向验证通过后按已有授权自动发布，运营监督异常。沿用完整 develop 发布、自动重启等空闲、明确重启另行处理的决定。
- 待优化：发布请求与发起任务互等。建议提交后释放执行，合并同版请求，记录阻塞原因、实际版本及原处通知；整包存在未审改动时的处理待讨论。复盘 RESTART-20261212-01。涉及 scripts/negus-supervisor.mjs、negus-backend.mjs、negus-frontend.mjs、windows/server/request-handler.mjs、http/maintenance-gate.mjs。
- 验收建议：两单同时待发布，真实执行结束后只发一次，两原对话各收到结果；等待期间版本变化重新核对；草稿保留；真实运行中任务不因自动发布被中断。

**2026-12-12 · 确认与开发记录。** 更新人：技术研发，来源：后台任务 `7f19b272-d96b-40cb-a5cf-3c404b867caf`。用户确认：“可以，那你安排开发和审核吧”。原单补充：“持久登记成功才结束发起任务，登记失败明确返回。”“即使 HEAD 相同也要识别未提交文件变化；未审改动按既有完整发布规则阻挡，不将抢发处置记为用户已决定。”沿用完整 develop、自动重启等空闲、明确重启记录状态后直接接管的有效决定。上方“整包存在未审改动时的处理待讨论”由本次澄清补全：未审或待确认仍阻挡完整发布。没有新增抢发授权。

- 操作：员工任务核对整包和验收证据，核对发布授权。持久登记获回执后原任务结束；运营从 `node scripts/negus-release-request.mjs status` 查原任务、版本、作业阶段和阻塞原因。工作区变化重新核对；已开始且效果不明的作业先读实际版本，不自动重发。网页已有草稿和刷新规则不变。
- 涉及文件：申请、整包指纹与作业在 `scripts/negus-release-request.mjs`；`scripts/negus-watchdog.mjs` 承接，复用 `negus-supervisor.mjs`、`negus-backend.mjs`、`negus-frontend.mjs` 和原维护锁。忙闲原因来自 `windows/server/request-handler.mjs`、`http/maintenance-gate.mjs`；`windows/scripts/remote-room-demo.mjs` 将运行目录接入员工任务，`ui-feishu/server/{task-release-result,employee-task-extension}.mjs` 复用原账本通知与原生历史去重。操作说明见 `windows/server/tool-guides/maintenance/SKILL.md`。
- 助手代码评价／隔离证据（技术研发，2026-12-12）：修前两个任务各自申请维护许可均得到 409 busy。定向测试 `windows/tests/release-coordination.test.mjs`：两单同版、真实账本第三项忙、已有作业、同 HEAD 内容改变、核对新版、失败重试、核对实际版本、通知失败重发和重新加载均已覆盖。隔离作业 `67d51da7-3def-4de9-a555-ab41d36abc9f` 准备 2 次（第一次构建失败），实际前端发布 1 次，本机隔离 HTTP 读到 `fixture-42`。最后分别读取隔离供应商的 original-a、original-b 原线程，各含 1 条对应任务、同一作业号和版本。后端回退分支注入结果为 rolled-back，重复恢复未再发布；另用既有 supervisor 测试验证三次失败后启动回退子进程。
- 用户体验评价：本次为隔离开发验收；独立代码审核、线上体验及正式发布不在本单执行范围。

**2026-12-12 · 风控原单 56e9ef3b-e5cf-4207-9de9-985338e87a99 三项复验修正。** 更新人：技术研发。原话：“以实际运行版本为基线，含已提交未发布和未提交完整develop变化”“从校验过的同一快照构建发布”“明确区分发布失败已回退与回退失败并带实际版本”。补正上一条实施评价，不替代既有发布授权与门禁。

| 修正与涉及文件 | 本次隔离复验（仅三个失败点） |
| --- | --- |
| `scripts/negus-reviewed-source.mjs`、`negus-release-request.mjs`：按维护门禁的服务身份、活动后端和 HTTP 网页版本定位运行源码清单，与完整 develop 文件内容比较。旧版本缺少匹配清单时阻挡自动发布；受控整包重建时建立清单。 | 运行版 live-A；后端文件已提交但未发布，前端有未提交修改。实际范围同时列出两个文件，申报低风险纯前端被拒绝。 |
| `negus-releases.mjs`、`negus-supervisor.mjs`、`negus-frontend.mjs`：校验固定目录里实际复制的字节，将该目录传给候选复制与构建；保留等待及发布前的工作区重核。 | 隔离构建器把原工作区改为 temporary，读取构建输入后还原为 approved。发布的资源和 HTTP 版本均为 approved。 |
| `negus-frontend.mjs`、`negus-release-request.mjs`、`ui-feishu/server/task-release-result.mjs`：恢复备份后再读 HTTP，对比回退目标，按实测写作业账本并走既有原处回传。 | 隔离 HTTP 返回 live-A：账本 rolled-back，两原线程各 1 条“发布失败，已回退”及 live-A。返回 other-live：账本 rollback-failed，两原线程各 1 条“发布失败，回退失败”及 other-live。 |

定向证据：`node --test windows/tests/release-review-gaps.test.mjs`，4/4 通过。原协调测试仅适配运行基线夹具，未重跑通过项。本单未操作线上服务，复审和获准的整包重启由原对话负责；首次建立源码清单须使用本版流程新准备候选快照。

### 当前交付要求 · 2026-12-12 20:02 · 产品分析

用户原话：“第二点我只是举一个例子，而不是真的手动，肯定是要做自动化呀。”撤销产品分析对“接受手动续办”的误读，沿用自动恢复决定。用户希望已验收功能优先上线。首次旧版升级需要一次空闲窗口，单独记录。

| 操作 | 通过条件 | 交付证据 |
| --- | --- | --- |
| 长任务进行中发布新版 | 完成升级后自动在原线程续办，无需再发“继续”，原处仅收到一次结果 | 下方发布与回退隔离记录 |
| 等回执时在原会话停止 | 用户取消落盘，迟到回执不触发续办 | receipt-stop |
| 回退清锁后、续办启动前再次退出 | 重新启动后自动续办一次，已完成操作不重复 | 下方旧版独立进程验收 |
| 确认上线 | 运营核对实际作业与运行版本，产品从原入口验证 | 记录实际运行结果 |

### 2026-12-12 · 产品分析 · 自动发布遇到后台长任务
用户原话：“所以要建立一个我们重启之后恢复之前后台任务的机制。”“就是我们重启之前可以让任务暂停，然后接着重启完之后再让它们恢复。”
替代此前自动更新必须等待所有后台任务自然结束的条件。沿用 restart-resume。整包核对完成、准备就绪后，暂停派发新工作，持久记录原任务进度和已产生的操作，确认安全暂停后重启。新版或回退版健康后只续办本次暂停且仍未完成的原任务，用户停止优先。外部操作结果不明时先核实，避免重复执行。验收用持续运行的第三项任务，验证发布先于长任务完成，恢复后原对话收到一次结果。上轮仅验等待空闲。实施和验收记录见下。

**2026-12-12 · 技术研发 · RESTART-20261212-01 · 原单 c7863ae4-1888-4e44-8cf8-a4ad218db6af**

- 有效范围沿用上述决定和 [HANDOFF-06](../FEAT-002/员工派工与回传.md#handoff-06)。保留发起单完成、源码复核、发布锁及前台保护。纯前端不暂停任务。后端候选就绪后，暂停员工派发，按实际线程和轮次区分后台执行与其他活动。没有安全暂停入口的执行仍阻挡重启。
- 发布入口为 `scripts/negus-release-request.mjs`、`negus-backend.mjs`、`negus-supervisor.mjs`。门禁在 `windows/server/request-handler.mjs`、`http/maintenance-gate.mjs`、`execution-tracker.mjs`。保留任务列表和原会话停止入口 `ui-feishu/server/task-routes.mjs`、`windows/server/routes/conversation-message-routes.mjs`。
- `ui-feishu/kernel/task-kernel.mjs`、`native-task-runtime.mjs`、`ui-feishu/server/employee-task-extension.mjs` 在原账本记录作业、线程、轮次、进度位置与工具回执编号及状态。原线程保留正文和操作详情。工具结果待核实时延后暂停。收到暂停终态后才放行，暂停不发结果。准备失败解锁，候选或回退版通过健康检查后按作业解锁。在原线程用原模型、推理档位开续办轮次，重新核对历史和回执。用户停止或原执行已完成时不续办。
- 技术验收（2026-12-12）见 [release-pause.test.mjs](https://github.com/sukiandfds/negus/blob/9c9c361df566deb7b8ede2b1287821fd4728c5e5/windows/tests/release-pause.test.mjs)。执行 `node --test windows/tests/release-pause.test.mjs`，6 个子场景全部通过。两份同版申请合并一次，持续运行的第三单未完成时 HTTP 已读到 new，候选连续失败三次后回退场景读到 old。两条路径均沿用同一任务、一个线程、两个轮次。重复解锁、重开账本后原处仍仅一条结果。另验任务列表竞争停止、任务对话暂停后停止、停服前复核失败解锁和暂停时自然完成。各场景先验前台拦截、外部操作未结束拦截、纯前端切换不打断。原维护门禁、活动目标及 supervisor 定向回归 5 项通过。
- 体验评价（2026-12-12）仅隔离验收。实际走本地员工派工 HTTP、协调器、门禁、临时目录发布、HTTP 版本读取、账本重开和回传队列。已审核申请为夹具，原生模型与对话历史由测试端模拟，进程切换以关闭和重开任务服务代替。外部操作核对依赖原生历史，未向外部服务发送请求。待独立审核，未上线。

**2026-12-12 · 技术研发 · 独审 3af73802 对 f2c16a3e 的三项补修 · RESTART-20261212-01**

本记录修正上轮隔离验收范围。上轮回退只切换了网页版本，重开的仍是新版任务服务。指定旧快照 `1797070241695-e21b1bb0` 的门禁没有 `taskPause`，旧内核启动时会将暂停单重新核对为中断，旧门禁 DELETE 也没有作业回执。旧快照保持只读。

1. 首次受控切换须在另行授权后执行。安装目录运行 `node scripts/negus-release-request.mjs scope`，按实时基线完整复核 develop，验收清单须匹配完整 version。由有回传的在办员工任务将 scope 的 head、version、files 连同 target=backend、evidence、pending=false 放到工作区外的核对文件。运行 `node scripts/negus-release-request.mjs request <在办任务编号> <核对文件路径>`，收到 registered 后发起单结束。安排一次停止新增工作的空闲窗口，旧门禁忙时保留执行，由 watchdog 下一周期重查。旧单自然完成并回传、前台空闲后才取得普通维护许可。若持续忙碌，首次升级保持等待，禁止用 interrupt 或默认强制交接代替。版本变化先重审并 recheck。用 `node scripts/negus-release-request.mjs status` 和 `node scripts/negus-supervisor.mjs status` 对照作业、活动快照与网页版本，核对新门禁 taskPause=true 后才具备后续自动暂停能力。此后沿用完整审核及发布锁，长任务在安全点暂停，健康后原单续办。
2. `scripts/negus-backend.mjs` 仅对旧版门禁和员工模块匹配、有本作业暂停账本的回退，校验候选快照后预载其中的 `scripts/negus-legacy-task-bridge.mjs`。通过 Node registerHooks 为旧员工服务接入支持暂停的任务内核和执行适配器，旧路由、原门禁鉴权及原处投递继续使用。回退版健康后凭相同作业解除暂停，停止优先。普通首次升级回退没有暂停单，直接使用原版。兼容回退依赖已校验候选中的恢复模块，保留该快照至原任务恢复，模块校验失败时拒绝用旧内核打开暂停账本。
3. `ui-feishu/kernel/native-task-runtime.mjs` 在暂停终态与中断回执后复读原轮次，对照事件中出现的操作编号。`task-kernel.mjs` 在同一次账本提交中写入最终进度位置、操作状态及缺失回执。结果不明时作业退回 waiting，原单保留暂停，其余工作解除限制。定期复核或点核对后，记录补齐才允许原单续办。续办输入统一由执行适配器生成，沿用原线程历史和已完成操作，不重新发送初始要求。

定向证据（2026-12-12）执行 `node --test windows/tests/release-transition.test.mjs`，7 个子场景均通过。initial 验证旧门禁忙时 409、原单完成回传后空闲放行。raw-rollback 复现旧版直接打开暂停单产生 interrupted。rollback 实际加载旧员工服务、请求处理器和门禁，候选三次失败后原编号 same、线程 thread、模型 model-A、high 从 before 续至 after，重复解除后来源历史只一条结果。stop、session-stop 分别从旧任务列表和会话接口停止，续办次数均为零。unknown、lagging 在保存后注入操作，分别验证结果未定、事件先于历史到达时发布保持 waiting，复核补齐后才启动一次。隔离环境使用临时账本、回传队列和本地 HTTP，模型、外部效果和进程切换为夹具。未运行旧服务进程、未访问线上、未发布。待独审复核。

**2026-12-12 · 技术研发 · 独审 eb136cdf 对 4882764e 的两项补修 · RESTART-20261212-01**

上次只验了持锁期间停止和解锁后连续运行。新增两项专门验清锁后的中断点，原 7 项沿用独审结果。

- 原会话点击停止。发布因外部回执待核对退回等待后，维护锁已释放。原先仅检查锁，导致停止返回 409。`windows/server/routes/conversation-message-routes.mjs` 在原会话授权后核对任务、会话、线程与暂停轮次，待核对单仍由原停止入口取消。receipt-stop 先复现 409，修后实际 HTTP POST /api/session/interrupt 返回 202，账本为 interrupted、cancelRequested=true，补回执、核对并重开账本后启动 0 次。
- 回退解锁后再次退出。原先仅按 releaseHold 选择兼容模块，清锁后排队记录还在，二次启动却漏载。`scripts/negus-backend.mjs` 与 `scripts/negus-legacy-task-bridge.mjs` 共用 `ui-feishu/kernel/task-kernel.mjs` 的原作业识别，在调度前核对尚未确认启动的续办记录。已取消单排除，启动确认后移入 releaseHistory。已写入原生启动意图的轮次不重复发送。queued-reopen 在排队提交时关闭隔离任务服务，确认锁为空、原单 queued、启动 0 次。独立 Node 进程按持久记录选择并预载校验过的兼容模块，打开实际 1797070241695-e21b1bb0 员工任务服务与回传队列，原单 same 在 thread 上由 before 续到 after，model-A、high，启动 1 次，来源历史 1 条结果。确认后再用原版打开，兼容选择为空，结果仍为 1 条。
- 隔离复验命令为 `node --test --test-reporter=spec --test-skip-pattern='^(initial|raw-rollback|unknown|lagging|rollback|stop|session-stop)$' windows/tests/release-transition.test.mjs`。新增两项通过。原生模型和来源历史使用夹具，仅载入旧版模块，未改快照、未操作在线服务。待复审。

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** 本机 version_get、system_status 与 supervisor 版本一致。隔离 7 项定向运行中，两条停止及一条明确重启的续办用例通过。真实模拟门禁保存在跑原单，重开同线程、有新轮次并读回结果；用户停止到达后保持停止。生产未执行重启、发布或停止，当前网页只读版本。
- **后续代码审核：** M10 部署参数已通过代码审核，生产原入口待复验。
- **涉及文件：** scripts/negus.mjs；scripts/negus-supervisor.mjs；scripts/negus-backend.mjs；scripts/negus-release-request.mjs；scripts/negus-watchdog.mjs；windows/server/app-update/{routes,web-version}.mjs；windows/server/http/maintenance-gate.mjs；脚本受控 restart、http/maintenance-gate.mjs、tasks/task-kernel.mjs 的 pauseRelease/resumeRelease、task-recovery.mjs；会话停止外部 MCP conversation-tools.mjs 的 turn_interrupt 与网页共用 conversation-interaction-routes.mjs。
- **共用与差异：** 版本读取共用 web-version；发布/重启为脚本与 supervisor 共用链路。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
- **底稿：** [隔离-MCP收发与重启续办.log](../../../../work/quality-audit-20261214/隔离-MCP收发与重启续办.log) · [首批-MCP.json](../../../../work/quality-audit-20261214/首批-MCP.json)

### 2026-12-16 · 紧急发布耗时与交接

用户原话“维护手册可能需要更新，删除不必要的步骤。所有内容你都可以保持质疑，尝试修改。我只看最后效果。”“就不应该有任何等待的逻辑！”

- 沿用原发布入口。前端 `rebuild --follow` 给出安排和同一作业的终态，发布后通过版本接口核对。重启写入作业和受托进程编号后交接，不设倒计时。用户停止、暂停续办、失败回退和身份核对沿用原定义。普通前台对话仍可能因重启中断。
- 涉及 scripts 下 negus.mjs、negus-frontend、negus-reviewed-source、negus-releases、negus-service-common、negus-backend、negus-supervisor 及两份维护说明。源码按序生成清单，分批并行处理，独立复制依赖，类型检查与打包都须通过。
- 助手检查代码评价（2026-12-16） 同一份 2868 文件清单各测一次，准备由 34.099 秒降至 17.911 秒，构建和校验由 43.353 秒降至 30.761 秒，按总计时从 77.452 秒降至 48.671 秒。隔离作业 1797434779122-53868 从安排回执到 status 核对 2.444 秒，临时服务、最小构建夹具，前后进程不同，接口版本与候选一致。发布、回退、续办、用户停止与手册共 14 项定向检查通过。未发布或重启生产。
- 用户体验评价（2026-12-16） 反馈紧急任务耗时过长。生产入口尚无改后对照。

**2026-12-16 · 发布回执提速。** 用户原话“也不要什么进程退出之类的了”“只看重启那个时刻的任务就好了啊！”独立前端发布写入结果并释放发布锁后即回传，私有目录由原工作进程异步清理。明确重启时保存当时运行中的前台轮次，重启后用原队列续办，后台任务沿用原账本。助手检查代码评价（2026-12-16） 隔离回执、原对话续办及手动停止通过，未切换生产。用户体验评价（2026-12-16） 用户要求聚焦提速，尚无线上整轮耗时对照。


### 2026-12-20 · 发布变更记录

按运行中的后端编号和网页构建号匹配源码清单。整包重启在 `runtime/negus-release-state.json`、前端发布在 `runtime/frontend-release.json` 写入 `changes`，记录上一构建号及新增、修改、删除的文件路径。缺少可匹配清单时为 null。审核范围和发布差异共用 `scripts/negus-reviewed-source.mjs` 的文件比较。涉及 `scripts/negus-supervisor.mjs` 和 `scripts/negus-frontend.mjs`。

### MOBILE-20261227-01 · 切回重连及受控发布

- 用户评价及原话（2026-12-27）“保留已上线进度卡及并行工作。”“按维护技能核对范围并受控发布，核对线上版本、作业编号和实际收发，提交推送本次改动。”
- 助手评价（2026-12-27）基线 feishu-my4oz1xp、后端 1798300330955-dc44996d。切回沿用版本检查和草稿保护。与基线比对 11 个前端及 4 个后端文件差异，进度卡原有改动保留。断流、追赶目录、同轮追加与图文回执验收见 FEAT-001、003 同编号。
- 发布记录（2026-12-27）dbb05f7 已推送。受控作业 1798306960915-28470、1798307082043-28711 交接时均报告“存在结果待核对的外部操作，保留原执行”。只剩本单 85d05f0d-65c5-4229-ac5b-2b4e374894fd 在运行。该临时任务来自普通对话，缺少自动发布所要求的 agentId，登记被拒。原版 feishu-my4oz1xp 继续运行。候选网页连线上服务，测试 01a2b375-1175-7641-9f49-f1c61c849b1c 引用图文提交 msg-my4pn5f7-76d0f961-2b60-4f8a-bbf1-52375805b674 一次，网页和 MCP 均读回“图文收到”。本单结束后需从来源对话重核整包，执行受控重启并核对线上版本和实际收发。
- 2026-12-27 来源对话接手后，受控作业 1798307293259-29225 一次启动成功。后端 1798307285262-5d37ed5e，公网和 MCP 均为 feishu-my4pq7bk，健康 ready。公网旧游标 6323 返回 connected、gap=true、replayed=0。390×844 Chrome 使用正式前后端，缩短超时模拟图片准备挂起、上传挂起及迟回执，均保留引用图文，重试仅提交一次。原测试线程 01a2b375-1175-7641-9f49-f1c61c849b1c 提交 msg-my4prg4n-3ef3d403-9ca0-446d-a2e6-e0a6b57be518，网页及 MCP 读回“复验收到”。未在原手机复测。

### 2026-12-27 · ORIGIN-20261227-01 发布复验
- 受控作业 1798350032565-43515 一次启动成功，后端 1798350024563-8efbb1d3，前端 feishu-my5f6995。MCP 健康 ready。旧任务 5b6841a9-b102-4979-99fe-5527ab023103 的 MCP creatorName 为 Negus 助手，390px 网页后台列表和对话标题均为“来自 Negus 助手”。本次动效派工的列表署名一致。独立创建的测试对话仍有模型名，未改写历史。按标题搜索时另见 Codex 目录搜索失败，按后台分类核验通过。

- 2026-12-27 正式发布。作业 1798356745213-50319 因外部操作交接失败保留原版。后台清空后作业 1798357069726-51202 一次启动成功，后端 1798357061690-a6187cef，公网 feishu-my5jd2vk。
