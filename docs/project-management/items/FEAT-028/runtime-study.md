# Dot 可以直接接入什么，Negus 还缺什么

2026-12-14 · [需求原话与交付边界](item.md#ongoing)

**判定标准**　Negus 能通过公开、受支持的程序向同一个人助理交办，离开页面后助理仍能跟进，服务端能收回工作结果并调整、停止。把消费产品、开发者执行环境和第三方客户端分开查。本次查阅了公开说明、命令帮助、协议及开源代码，未登录第三方账号、安装替代执行器或开通计费。

## 1. OpenAI 现成程序

- [Dots 概览](https://learn.chatgpt.com/docs/dots)和[使用说明](https://help.openai.com/en/articles/20001530-getting-started-with-your-dot)给出面向用户的交办、跟进、计划、接管和暂停入口。[官方架构图](https://learn.chatgpt.com/docs/enterprise/dots-security)明确了主助理、保留的对话和笔记、独立 Work 或 Codex 线程、工具执行环境、动作审核与结果返回。主动研究仅在授权范围内读取和记笔记，用户明确交办的动作另按权限执行。图中没有调度源码或完整决策算法。
- 本机 ChatGPT 附带 `codex-cli 0.177.4`。查 `codex --help`、`codex app-server --help`，再用 `codex app-server generate-json-schema --out <临时目录>` 导出协议，`ClientRequest.json` 的 110 个请求中有 `thread/goal/set|get|clear`，未见 Dot、定时调度或自动化请求。对照[命令参考](https://learn.chatgpt.com/docs/cli/reference)、[更新记录](https://learn.chatgpt.com/docs/changelog)、OpenAI 组织名含 dots 的仓库检索（该次 0 项）。这些证据仅覆盖被查入口。
- [OpenAI Agents API](https://developers.openai.com/api/docs/guides/agents-api/overview)支持自建助理、托管会话、事件与续办。[官方产品区分](https://learn.chatgpt.com/docs/working-with-agents)将开发工具与个人 Dot 分列。未查到用公开 CLI 或 SDK 操作既有个人 Dot 的官方接口。[quivent/Dots](https://github.com/quivent/Dots)是第三方客户端，未作为官方程序接入。

## 2. 同类产品

| 对象 | 官方公开能力 | 对 Negus 可用的部分及差距 |
| --- | --- | --- |
| [Meta Muse](https://muse.ai/) | 个人云电脑、工具、偏好与主动建议，用户可以接管和批准操作。 | [连接器](https://platform.muse.ai/docs)让 Muse 调用服务。已有 Muse 调用 Negus 的通用 MCP 路径，调用方向相反。[Muse Code](https://dev.meta.ai/docs/muse-code)的 `muse serve` 支持程序驱动编码会话，文档没有把它接到用户的个人 Muse 上。 |
| [Claude Duet](https://support.claude.com/en/articles/17631495-get-started-with-claude-duet) | 主动检查连接的应用，准备草稿、追踪沉默的事项、安排周期工作，在需要时询问本人。 | [独立应用](https://claude.com/resources/articles/claude-duet-waitlist-lifted)供本人操作。[Claude Managed Agents 的定时部署](https://platform.claude.com/docs/en/managed-agents/scheduled-deployments)能按计划启动开发者配置的代理、查看运行记录，未见用它控制已有 Duet 的说明。 |

这两家均有可编程的相邻产品。改用这些服务涉及新计费、数据传输、授权和原助理上下文迁移。本轮沿用现有执行环境，不默认连接个人邮箱、日历、第三方账号或新模型。

## 3. 外部体验与开源实现

[Tom’s Guide 求职实例](https://www.tomsguide.com/ai/chatgpt-dots-can-now-hunt-for-jobs-while-you-sleep-heres-how-to-set-it-up)把持续工作拆成了解用户条件、跨时间查找、筛选后反馈。[Lifehacker 的 Dots 与 Muse 对照](https://tech.yahoo.com/ai/chatgpt/articles/tested-chatgpt-dots-meta-muse-203000710.html)记录了从日程生成邮件草稿、本人确认后发送。两例只作为可观察行为的参考。

以下是固定版本的源码核查，未运行第三方项目，不评价其线上稳定性。

| 项目 | 读到的实现 | 可借鉴与需补足 |
| --- | --- | --- |
| [OpenDot 调度](https://github.com/itumor/opendot/blob/e0b050de0cc80a8d24325bf38ba99283b16059da/plugins/dot-scheduler.js#L86-L125)与[持久状态](https://github.com/itumor/opendot/blob/e0b050de0cc80a8d24325bf38ba99283b16059da/plugins/dot-core.js) | 到点把事项放入收件箱，重开时合并错过的周期，后续目标轮消费。 | 借鉴休眠后只补一次。仅写进收件箱不足以交付，需核对执行轮确实启动、成果能读回。 |
| [OpenClaw 默认主动任务](https://github.com/openclaw/openclaw/blob/cf319533fdc03828737ba06ff1e745ac8c5ddb94/src/cron/default-proactive-job.ts#L22-L55) | 绑定主会话、空闲时检查、无检查内容时跳过、无进展可以静默。 | 借鉴空闲与静默规则，明确检查清单，避免重复旧任务。由实际进展决定是否打扰用户。 |
| [OpenMausBot 主动工作](https://github.com/milind-soni/OpenMausBot/blob/c02f615769dfce9468d0ef84b2b26bee1ecacd49/server/host/proactive.ts#L160-L228) | 例行检查与模型执行分开，管理读取范围、进度游标与草稿。 | 借鉴先查变化再使用模型，按项目约束输入，把对外行动留给现有审批。 |
| [Hermes 作业](https://github.com/NousResearch/hermes-agent/blob/08b86d163caedc53e3ac051a9b493c5ea152260b/cron/jobs.py#L2573-L2658)与[调度](https://github.com/NousResearch/hermes-agent/blob/08b86d163caedc53e3ac051a9b493c5ea152260b/cron/scheduler.py#L3954-L3988) | 到期作业认领、续期、批次互斥及失败处理。 | 借鉴先持久化执行标识、核实已启动的操作。多次触发和重启都要用真实执行与回执去重。 |

## 4. 逐项映射到 Negus

下表记录首版上线后的差距。后续实现、测试和发布结果写回 [updates.md](updates.md)。

| 行为 | 现有依据 | 研发选择 |
| --- | --- | --- |
| 同一助理持续接手和用户补充 | 员工主对话、历史、项目记忆与真实身份，`windows/server/employees/`、`external-assistant/project-data.mjs`。 | 复用原线程和可见项目。新开发按事项持久保存目标、授权、当前进展、上次依据和下一次检查条件。 |
| 定时、一次性提醒、自己选择回访时间 | `windows/server/desktop/desktop-automations.mjs` 只读桌面日程，原生 [Goal](../FEAT-018/item.md#goal-auto-turn) 负责当前线程推进。 | 类似但缺跨时段唤醒。新开发由服务驱动的到期执行、任务变化唤醒、错过合并、空闲检查与重启恢复。保留已有日程与目标。 |
| 主动调查、筛选、制作有价值的成果 | `dot/briefing.mjs` 读任务、回执、状态与日程，`models/model-provider-service.mjs` 的 `complete` 支持现有渠道无工具判断。 | 类似但简报仅截取文字。需要模型基于授权的实际资料分析变化、判断下一步、产出草稿或交付物、选择继续或等待。新资料仅作为数据，权限始终取自原始授权。无实质变化不重复打扰。 |
| 交办执行、验收与补做 | `tasks/employee-task-extension.mjs`、`task-kernel.mjs`、`task-delivery.mjs`、`follow-up-queue/` 已有真实执行、来源、回执与取消。 | 复用任务内核、实际模型路由和原处投递。现有交办绑定活跃轮次，需给持久事项绑定可验证的原始授权，结果回来后还要核对目标并决定下一步。禁止伪造活跃用户或循环派工。 |
| 权限、暂停、停止、恢复 | `external-assistant/tools.mjs`、`execution/execution-policy.mjs`、既有审批与[重启恢复](../FEAT-009/item.md#restart-resume)。 | 复用现有范围、凭据复核、停止权和本人审批。新增每次执行前后复核、撤权即停、并发隔离、失败退避与有界用量，终止要清理在途执行和未来唤醒。 |
| 网页、通用 MCP 和历史 | `dot/routes.mjs`、`dot/tools.mjs`、`ui-feishu/shared/features/dot/` 已有简报和关注。 | 复用现有导航与组件。新增自然语言交办、持续事项的调整与控制、查看结果和下一步，网页及通用 MCP 操作走同一业务层。旧关注不自动转为授权。 |
| 云电脑和外部应用 | 已有本机执行、授权项目和连接器，未提供每人独立的长期云桌面。 | 近似能力。远端持久工作环境、用户接管、第三方数据源若需要引入，需另做隔离、资源和账号授权。不得把本机执行说成已提供官方云电脑。 |

**验证重点**　用能产生真实变化的样例，如交办持续核对项目交付，离开后新增一份结果。检查助理是否自行判断还缺什么、在授权内继续做、生成可读的结果并在原对话主动反馈。再给出第二次变化，确认保留上次判断。触发时只收到“已受理”、只更新列表或只新增提示词均不算交付。
