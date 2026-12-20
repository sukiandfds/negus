# FEAT-028 更新记录

## 2026-12-14 · 首版上线核对与范围纠正

受控重启作业 `1797213967242-73854` 首次启动成功，活动快照 `1797213898585-9c0cbaea`，网页 `feishu-mxmmr5n9`。页面和简报接口均返回 200，网页及 MCP 读到四组简报，入口指向原助理。发布包含员工任务收尾修复。原验收只涉及简报、提醒和交办链路，单独记录[持续工作要求](item.md#ongoing)，后续开发验收见下方记录。

## 2026-12-14 · Dot 前后端与隔离验收

- **实现**：新增独立 Dot 导航和简报。“和助理说说”回到已有的长期助理对话；任务卡片回原对话、原群或任务对话。简报复用真实任务账本和投递回执，区分执行、排队、待确认、等待回复、停止、回传失败和完成；日程只展示已关联到可见对话的有效配置。读取失败时显示原因和重试入口。
- **共用业务**：网页 `/api/dot/briefing`、`/api/dot/follow` 和唯一通用 MCP 的 `dot_briefing`、`dot_follow` 使用相同的业务函数及数据。关注在同一工作空间的授权范围内共享，写操作保留真实操作者；接入助手需要派活或修复权限，本机只读授权保留只读，受信员工运行时按绑定项目操作。项目变更提醒只读已有任务数据、走原网页事件流，不运行额外模型。
- **验收**：真实 MCP SDK 分别连接外部 HTTP、员工运行时 HTTP、本机 stdio。对照网页实体读回和工具目录，核对私有任务、关联对话及日程隔离，验证写入真实署名、只读授权拒绝、旧版本已阅冲突、换读模型实例仍提示、取消关注及任务停止后重载原账本不再执行。原会话 MCP 提交和网页回执的定向回归通过。命令：`TMPDIR=/tmp node --test windows/tests/dot-parity.test.mjs windows/tests/mcp-conversation-parity.test.mjs`，2 项通过。
- **浏览器**：TypeScript 检查和 Vite 生产构建通过，构建产物写到隔离临时目录。Chrome 在 1440×1000 和 375×812 下操作真实页面与隔离 Dot HTTP、SSE，实点关注、跨对话提醒、页面重开、已阅、取消关注、数据读取失败及重试、回原对话和原群。核对长期助理入口指向原线程、草稿保留，消息、工作伙伴、任务和设置仍可打开。证据：[浏览器记录](evidence/result.json)、[电脑提醒](evidence/desktop-reminder.png)、[窄屏首页](evidence/mobile-overview.png)、[窄屏结果](evidence/mobile-result.png)。脚本：`DOT_BUILD_DIR=<隔离构建目录> DOT_OUTPUT=<证据目录> node ui-feishu/validation/dot-browser.test.mjs`。
- **范围和状态**：提醒在 Negus 内显示，以关注任务当前的最新变化为准，未提供系统推送或逐事件通知历史；计划只读取本机已有 Codex 自动化。测试使用隔离任务运行适配器，核对原助理线程以及停止、回执和存储链路；没有调用生产模型、使用生产身份派工或向生产会话发消息。工作区在 `develop`，本次未提交、推送、重启或上线。

## 2026-12-14 · 原派工回传核验

- 原任务完成后，员工执行器在清理时抛错，账本记录失败。保留原单和错误记录，未重派原工作。修复及回归见 [HANDOFF-06](../FEAT-002/员工派工与回传.md#handoff-06)。
- 简报的 `focusId` 由网页和 MCP 共用，优先显示等待决定的任务，其次是关注更新和进行中的工作。有独立任务对话时，进行中和已有结果都能直接打开它。浏览器从没有 view 的原对话链接进入 Dot 再后退，修复前原消息仍被遮住，修复后原消息和未发送草稿可见。
- 最终隔离验证执行 `TMPDIR=/tmp node --test windows/tests/dot-parity.test.mjs windows/tests/dot-handoff.test.mjs` 共 3 项通过。真实 MCP 客户端、任务执行器和账本配合隔离模型适配器，核对同一原任务的摘要、目标线程、完成与一次回传。TypeScript 检查和 Vite 构建通过，Chrome 1440×1000 和 375×812 通过，已更新[截图和操作记录](evidence/result.json)。未操作生产模型，未发布。

<a id="ongoing-delivery"></a>

## 2026-12-14 · 持续负责与自主工作

- **持续执行：** 从 Dot 页或原助理的通用 MCP 一次交办。后端按时间和真实项目变化触发检查，结合原对话和跨轮记忆决定产出、回访、询问或完成。用户授权后可用员工任务账本创建后台草稿，再由模型核验；选了保存项目成果时，核验正文另由已有成果库保存为可读、可下载的 Markdown。对外、仓库修改等只走已有本人处理入口，后台不执行这些操作。原简报关注、普通任务、Goal、旧日程和提醒沿用原入口。
- **状态与权限：** 保存真实发起者、原对话、项目范围、目标、进展依据、计划、成果和确认回执。相同编号重试沿用原事项或任务；恢复复用草稿任务编号，只有中断且没有落盘结果的草稿计算可能重试，可能再次占用模型用量。已写成果及对话反馈按稳定编号去重。运行中暂停、停止和撤权会请求取消，停止后不唤醒。按项目复核授权，实际模型请求最多并发 2 次，模型配额为每事项每天 12 次、全局每天 96 次，连续失败退避并暂停。
- **隔离验收：** 真实 SDK 走员工运行时与外部 HTTP 的唯一通用 MCP；真实 Responses 解析、任务账本、审批服务、成果存储、网页 HTTP 和历史合并使用临时数据。隔离响应流适配器位于 `windows/tests/fixtures/dot-ongoing-fixture.mjs`：模拟模型输出与供应商故障，无真实供应商请求。核对无人追加消息的到期执行、真实变化、跨次记忆、无变化静默、周期与模型回访、草稿核验、下载回读、跨项目拒绝、停止取消和重载、运行中重启复用原编号、故障退避、撤权和本人驳回。
- **真实模型补充记录：** [已有模型的隔离项目实测](evidence/ongoing-live-first.json)记录 `gpt-6.2-sol` 对同一隔离事项的两次事实更新，首次建议继续，第二次在重开服务后沿用记忆完成，网页和 MCP 原对话结果一致。[两次草稿实测](evidence/ongoing-draft-live.json)另用随机借阅卡数量、隔离文件和时钟，在到期前断开 MCP。真实模型作出判断、派发后台草稿、核对数量和时段，项目成果文件经 `file_read` 读回，内容与网页、MCP、原对话一致，重开服务后仍只有一条。本人审批仅在隔离环境测试。
- **网页验收：** Chrome 1440×1000、375×812 从实际导航进入 Dot，新建、选择文件、指定公开网页、授权后台草稿和项目成果、查看证据及下载文件，再暂停、补充指示、恢复、停止并回原对话；MCP 读回同一件事项和原对话的实际反馈。[操作记录](evidence/ongoing/result.json) · [电脑](evidence/ongoing/1440-result.png) · [手机](evidence/ongoing/375-result.png)。脚本 `DOT_BUILD_DIR=<隔离构建目录> DOT_OUTPUT=<证据目录> node ui-feishu/validation/dot-ongoing-browser.test.mjs`。
- **回归与发布：** `node --test` 的 [17 项定向验证](evidence/ongoing-tests.json)通过，覆盖 Dot 持续工作、简报与关注、原派工回传、网页/MCP 消息一致及重启与停止；TypeScript 和隔离 Vite 生产构建通过。分支 `develop` 与本地跟踪引用 `origin/develop` 的提交差为 0/0，本轮改动留在完整工作区。未提交、推送、重启或发布。

### 2026-12-14 · 独立复核

- 通过原网页和通用 MCP 重现并修复了单次执行再次唤醒、定期任务受临时变化推迟、原会话增量读取漏掉较早时间的回报、未经核验的单次草稿被标完成。并行交办三项，停止其中一项释放执行位置，其余两项独立交付。重开后已停止的事项保持停止。
- [公开网页实测](evidence/ongoing-public-read.json)使用公开示例站点，网页读取走真实网络，判断用隔离适配器。定时到达前断开客户端，读取后核对网页和 MCP 的来源链接。浏览器测试使用隔离网页响应。直接上传最多 6 个 UTF-8 文本，每个 6500 字以内。每项最多指定 3 个公开 HTTPS 文本地址，每页取前 8000 字并标明节选。无第三方登录、云桌面或自动外发。
- 复验命令为 `TMPDIR=/tmp node --test windows/tests/dot-*.test.mjs windows/tests/mcp-conversation-parity.test.mjs windows/tests/restart-running-tasks.test.mjs windows/tests/restart-user-stop.test.mjs`。独立的 `NEGUS_DOT_LIVE=1 node windows/tests/dot-draft.live.mjs` 只用于明确启用的真实模型验收，每次最多 3 次调用，使用现有配置并消耗模型额度。测试不改生产对话。

<a id="briefing-history"></a>

### 2026-12-14 · 简报区分执行和回传，折叠历史异常

- 取本机员工及群任务的脱敏状态，隔离运行旧快照和开发版共用简报函数。原 51 项有 15 项完成但回传失败、15 项失败、21 项中断。新版 15 项进入已有结果，36 项进入历史异常，双重异常保留两个状态。532 条记录的标识集合及 51 项关注版本保持一致。未重跑或补投生产任务。
- 先用相同分布在旧逻辑复现“按需处理”多出 51 项，再运行 `dot-parity.test.mjs` 与 `dot-handoff.test.mjs` 共 3 项通过，核对网页与真实通用 MCP 读取同一隔离数据。类型检查、隔离生产构建及 Chrome 手机、电脑实点通过。覆盖等待确认排首位、查看成果和回传原因、展开收起 36 项、关注和原对话。[操作记录](evidence/briefing-history/result.json) · [手机](evidence/briefing-history/mobile-overview.png) · [电脑](evidence/briefing-history/desktop-reminder.png)。
- 用户授权将新版持续事项和简报修复一并发布，按完整 develop 工作区走受控重启。
- 已安排完整 develop 受控重启，维护作业 1797222917574-88876，后台进程 89096。恢复后核对实际版本和网页及通用 MCP 的简报。
- 2026-12-14 12:35，维护作业 1797222917574-88876 已完成，首次启动成功，运行版本 `1797222908607-35e82dae`。通用 MCP 返回的网页版本 `feishu-mxms49ys` 与运行快照一致。技术研发可见范围内，首单已归入历史异常，持续交办开发单列在已有结果，持续事项列表读取成功。

## 2026-12-14 20:15 +08:00 · 质量审查（MCP 实测）

- 状态：implementation_in_progress
- 本次更新：2026-12-14 质量审查按要求跳过 Dot 个人助理实测，仅记录现状：windows/server/dot/ 四个模块与 ui-feishu/shared/features/dot/ 在档，dot/ongoing.mjs 635 行超过 500 行上限；旧证据 runtime/dot-follows.json 为运行时数据未创建。
- 用户影响：本轮未验证 Dot，既有状态不变。
- 证据：work/quality-review-20261214/report.md
