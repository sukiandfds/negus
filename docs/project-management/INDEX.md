---
document_type: project_management_index
schema_version: 1
project_id: negus
last_updated: "2026-12-14"
---

# 项目管理目录

先按功能找到条目，读取用户原话、后续澄清及有效决定，再修改代码。维护规则见[助手工作规则](../../AI_ASSISTANT_WORK_RULES.md#需求原话与澄清2026-10-30)。实现、发布与用户验收分开记录；旧条目的状态按其登记日期理解，不能直接当作今天的运行结论。

开发或审核 Negus 代码前，先读[傻逼程序员表](reviews/傻逼程序员表.md)和[用户吐血表](reviews/用户吐血表.md)的案例，再核对本次需求原话。验收应覆盖用户要完成的最后一个动作。

## 按功能找需求

**[全产品共用规则与用户原话](items/FEAT-025/item.md#ai-parity)**　需求定义 → 开发网页和 MCP 共用的业务函数 → 助手通过 MCP 验收 → 上线 → 用户从实际网页入口使用。

| 功能 | 阅读入口 |
| --- | --- |
| 仓库清理、共用代码、测试整理 → 目的、标准与剩余工作 | [PM-004 · 仓库清理](items/PM-004/item.md#repo-cleanup) |
| Dot（旧版已移除，等待重做）→ 个人助理、持续交办、主动跟进、提醒与进度 | [FEAT-028 · Dot](items/FEAT-028/item.md#dot) |
| 员工开工 → 能力索引、查询同事任务进度与原链接 | [CAP-INDEX-01](items/FEAT-025/员工能力索引.md) |
| 消息 → 员工与后台任务头像、摘要署名 | [FEAT-027 · 员工识别](items/FEAT-027/item.md#employee-identity) |
| 手机消息列表、头像侧栏、对话页 → 对标飞书统一视觉样式 | [FEAT-027 · 消息列表与对话页精修、分类横滑](items/FEAT-027/item.md) |
| 消息 → 手机列表行距、普通与员工顶部消息和文件、右栏活动 → 当前对话 → 目标显隐 | [CHAT-HEADER-20261225-01](items/FEAT-027/item.md#chat-header-1225) |
| 消息 → 普通和员工单聊 → 本次目标、最近三项、自动归纳与正文首帧 | [FOCUS-20261225-01](items/FEAT-001/本次目标.md) |
| 对话详情 → 活动 → 全部对话、当前对话与缓存同步 | [CACHE-20261225-02](items/FEAT-001/对话详情.md#focus-daily-cache) |
| 消息列表 → 左侧插件栏、更多功能、主题快捷切换及全站圆角头像 | [RAIL-20261225-01](items/FEAT-027/item.md#2026-12-25--消息列表--功能菜单与全站圆角) |
| 设置 → 外观 → 主题、跟随系统与组件层次 | [THEME-20261225-01](items/FEAT-027/深浅主题.md) |
| 主题 → 切页、返回、共用组件及减少动态效果 | [MOTION-20261225-01](items/FEAT-027/主题动效.md) |
| 消息列表 → 员工日期、排序、摘要与跨端刷新 | [FEAT-001 · 列表同步](items/FEAT-001/从链接进入到最新内容.md#list-sync) |
| 对话输入框 → 补充回答、超时续办与开页跳位排查 | [ASK-20261224-01](items/FEAT-001/对话内补充回答.md) |
| 对话 → 向上翻历史、断页、顺序与去重 | [FEAT-001 · 历史合并](items/FEAT-001/从链接进入到最新内容.md#history-merge) |
| 消息列表 → 正在运行的线程头像绿点 | [CHAT-LIST-RUNNING-01](items/FEAT-001/消息列表运行绿点.md) |
| 普通对话 → 空闲后自动释放线程（暂缓：涉及线程唤醒） | [CHAT-IDLE-RELEASE-01](items/FEAT-001/空闲线程自动释放.md) |
| 对话框 → 系统提示（余额不足、员工切换模型、重启中断） | [CHAT-SYSTEM-NOTICE-01](items/FEAT-001/对话框—系统提示.md) |
| 对话消息气泡内出现渠道失败等状态提示 | [气泡内的状态提示及逐项对照](items/FEAT-001/对话消息气泡内的状态提示.md#bubble-source-audit) |
| 任务对话发送报“任务对话须使用原渠道” | [TASK-SEND-ORIGIN-01](items/FEAT-001/发送与历史的失败提示.md#task-send-origin-01) |
| 发送、插入发送、队列派发、重开历史中的失败原因 | [单聊操作及历史源码核查](items/FEAT-001/发送与历史的失败提示.md) |
| 群聊 → 员工唤醒补读、长历史压缩和原文回查 | [GROUP-CONTEXT-01](items/FEAT-002/item.md#group-context-01) |
| 群聊发送失败、回执与重试 | [GROUP-SEND-FAILURE-01](items/FEAT-002/item.md#group-send-failure-01) |
| 发送 /goal 设置目标的反馈 | [GOAL-SET-FEEDBACK-01](items/FEAT-018/item.md#goal-set-feedback-01) |
| 已发送附件卡的小字及悬停 | [CHAT-ATTACHMENT-CARD-01](items/FEAT-003/item.md#chat-attachment-card-01) |
| 员工单聊：前台沟通需求，后台开发，开发期间继续聊 | [HANDOFF-06 · 前台沟通与后台开发](items/FEAT-002/员工派工与回传.md#handoff-06) |
| 要求风控本人完成、不要再次派工、一单变两单 | [HANDOFF-05 · 指定员工不转派](items/FEAT-002/员工派工与回传.md#handoff-05) |
| 员工没接单、来源任务已经结束、原助手收不到结果 | [FEAT-002 · 员工派工与回传](items/FEAT-002/员工派工与回传.md) |
| 对话详情 → 活动 → 展开和收起 | [今天的单个话题](items/FEAT-001/对话详情.md#detail-expanded) · [日结的产品推进](items/FEAT-001/对话详情.md#detail-daily) |
| 对话详情：话题切换、阶段小结、需求与代码改动 | [FEAT-001 · 对话详情](items/FEAT-001/对话详情.md) |
| 员工主对话侧栏 → 话题、阶段、时间、需求与关键结果 | [FEAT-001 · 对话详情](items/FEAT-001/对话详情.md)；员工归属与公共会话见 [FEAT-002](items/FEAT-002/item.md) |
| 单聊需求检索：发送、历史、模型、压缩、详情、列表、派工 | [按操作找定义](items/FEAT-001/按操作找定义.md) |
| 员工切换模型、跨渠道切换慢；切换模型后，下条消息用谁？上次成功的模型显示在哪里？ | [FEAT-001 · 对话模型切换](items/FEAT-001/对话模型切换.md) |
| 用户原话、纠正与冲突处理 | [PM-004](items/PM-004/item.md) |
| 前端设计 → 现版与改版并排预览、样式确认、独立完成 | [PM-004 · 前端先审核](items/PM-004/item.md#frontend-preview) |
| 单聊缓存、发送、状态、配置、归档、分享 | [FEAT-001 功能导航](items/FEAT-001/item.md#功能导航2026-11-04整理) |
| 对话 → 复制消息链接、打开定位 | [MSG-LINK-01](items/FEAT-001/消息永久链接.md) |
| 从链接进入 → 首屏缓存 → 显示最新消息 | [ENTRY-READ-01](items/FEAT-001/从链接进入到最新内容.md) |
| 整页点击、输入和乐观消息延迟历史根因 | [FEAT-001 问题与根因](items/FEAT-001/item.md#2026-11-12-整页响应延迟与乐观消息迟到已知问题版本) |
| 后台任务并发时 `context_status` 请求风暴导致打字卡死（已发布生效） | [FEAT-001 现行问题与验收](items/FEAT-001/item.md#2026-11-16-后台任务并发导致上下文事件风暴与打字卡死待修复) |
| 历史图片导致发送变慢，待优化 | [调研与待办](items/FEAT-001/item.md#2026-11-04-含历史图片的长对话发送延迟待优化) |
| 派工分组错误、启动确认与优先 Negus 后台任务（严重问题） | [FEAT-002](items/FEAT-002/item.md#2026-11-17-严重问题派工渠道错误启动未核对和后台任务入口优先级) |
| 员工与群聊设计 | [FEAT-002](items/FEAT-002/item.md)；近期单聊派工澄清同时见FEAT-001功能导航 |
| 多业务项目、员工会话与工作项目的归属 | [FEAT-017](items/FEAT-017/item.md) |
| 摘要、引用预览、正文里的链接／附件／代码 | [CONTENT-PREVIEW-01](items/FEAT-003/item.md#content-preview) |
| 发图与看大图 → 附带原图、保存 WebP、下载原图 | [图片按钮](items/FEAT-003/item.md#image-controls) · [收发规则](items/FEAT-003/item.md#image-send-webp) |
| 对话附件 → PDF 压缩（后续开发） | [FEAT-003 · PDF 压缩](items/FEAT-003/item.md#pdf-compression) |
| 图片、附件与内容渲染 | [FEAT-003](items/FEAT-003/item.md) |
| 对话框 → 发送附件（含“附件已过期”子项） | [CHAT-ATTACHMENT-SEND-01](items/FEAT-003/item.md#chat-attachment-send-01) |
| 列表复制后看历史、同一回复重复 | [旧副本与消息身份](items/FEAT-001/item.md#copy-history-identity) |
| 消息 → 后台 → 删除对话慢、残留及误报完成 | [BG-DELETE-01](items/FEAT-001/后台对话删除.md#bg-delete-01) |
| 消息复制、分支、归档 | [FEAT-012](items/FEAT-012/item.md)、[FEAT-013](items/FEAT-013/item.md)、[FEAT-014](items/FEAT-014/item.md)；近期澄清见FEAT-001 |
| 对话转发与独立摘要 | [FEAT-024](items/FEAT-024/item.md) |
| 项目经理入口与项目记忆 | [FEAT-019](items/FEAT-019/item.md)、[FEAT-021](items/FEAT-021/item.md) |
| 保存 Negus 默认配置 → 新后台任务未指定模型时用谁 | [MODEL-DEFAULT-TASK-01](items/FEAT-022/item.md#negus-default-task) |
| 配置管理 → 刷新配置、部分分组缺失 | [FEAT-022 · 全部配置刷新](items/FEAT-022/item.md#refresh-configurations) |
| 编辑配置 → 选择测试模型、修改在用配置的默认模型 | [FEAT-022 · 测试与保存](items/FEAT-022/item.md#edit-active-model) |
| 模型配置与共享渠道 | [FEAT-022](items/FEAT-022/item.md) |
| 设置 → Codex → 技能、输入框技能面板 | “助手可用”与“技能面板显示”分开；默认只显示指定 5 个，按环境持久化，网页与 MCP 共用。 | [FEAT-001 · 技能面板](items/FEAT-001/item.md#f001-技能面板) |
| 模型配置 → 余额耗尽后 DeepSeek 整组配置消失（已知问题） | [FEAT-022 · 余额耗尽配置消失](items/FEAT-022/item.md#balance-config-disappear) |
| 消息 → 从当前位置分支看不到前文（已知问题） | [FEAT-013 · 分支缺前文](items/FEAT-013/item.md#fork-missing-history) |
| 小改自动发布、多个任务互等上线、后台长任务暂停与续办 | [FEAT-009 · 自动发布协调](items/FEAT-009/item.md#auto-release-coordination) |
| 用户要求重启 → 记录任务状态、重启后继续 | [FEAT-009 · 明确重启与任务恢复](items/FEAT-009/item.md#restart-resume) |
| 网页更新、重连检查、空闲自动刷新 | [WEB-UPDATE-01](items/FEAT-009/item.md#web-update-01) |
| 桌面工作空间 | [FEAT-023](items/FEAT-023/item.md) |
| 设备选择、直达、切换与旧链接 | [DEVICE-20261227-01](items/FEAT-006/item.md#device-entry) |
| 固定公网入口、分享链接与访问控制 | [FEAT-006](items/FEAT-006/item.md)、[FEAT-020](items/FEAT-020/item.md) |
| 操作记录、运营排障、功能使用分析、个人习惯与助手推荐 | [FEAT-026](items/FEAT-026/item.md) |
| 员工回复慢、工具间隔、页面回执和运营提醒 | [OPS-LATENCY-01](items/RESEARCH-005/item.md#ops-latency-01) |
| 系统使用日志与内部错误记录 | [RESEARCH-005](items/RESEARCH-005/item.md) |
| Cloudflare 与电脑工具 | [BUG-025](items/BUG-025/item.md) |
| Goal目标模式 | [FEAT-018](items/FEAT-018/item.md) |
| 员工对话 → 目标自动续跑、追加消息与达成提示 | [FEAT-018：运行进度与目标状态](items/FEAT-018/item.md#goal-auto-turn) |
| Orca 群聊运行时试验 | [FEAT-010](items/FEAT-010/item.md)；已暂停，不是当前路线 |
| 模块边界与文件精简 | [PM-003](items/PM-003/item.md) |

## 2026-12-14 质量审查汇总

41 个主条目按原目录进入，页内查找“质量审查汇总”。独立审查覆盖其中 14 项及 4 个专题。各页汇总是本次审查的唯一现状，updates.md 和截图初查保留当时记录。模块审核按完成与复核记录归类，派单、隔离验证和代码审核均不计入生产双入口通过。

- [实测报告](../../work/quality-review-20261214/report.md) · [模块计划与后续审核](../../work/quality-review-20261214/module-plan.md) · [独立报告](../../work/quality-audit-20261214/质量审查报告.md) · [18 处原写回索引](../../work/quality-audit-20261214/需求文档改动索引.tsv)
- 独立审查快照为后端 `1797248794436-e9c65a67`、网页 `feishu-mxn7j3je`。[137 项操作](../../work/quality-audit-20261214/MCP逐项状态.tsv)中 40 项生产部分读回、18 项隔离，生产双入口完整通过 0 项。[按入口核对共用业务](../../work/quality-audit-20261214/网页-MCP-共用链路.tsv)，验收按 [FEAT-025](items/FEAT-025/item.md#ai-parity) 以网页原入口和生产 MCP 读回同一结果为准。
- 专题包括[列表与正文](items/FEAT-001/从链接进入到最新内容.md#qa-1214)、[模型切换](items/FEAT-001/对话模型切换.md#qa-1214)、[队列与任务发送](items/FEAT-001/发送与历史的失败提示.md#qa-1214)、[员工派工与回传](items/FEAT-002/员工派工与回传.md#qa-1214)。两批均跳过 [Dot](items/FEAT-028/item.md#qa-1214)、[群聊](items/FEAT-002/item.md#qa-1214)及相关分支，静态登记保留。
- 开发收尾中，M11 图片客户端公共解析、M12 外部消息状态解析、M13a 员工任务授权拆分、M13b 对话位置同步拆分、M14b CI 与测试引用清理、M14c 文档清理及其 `macos/presets/README.md` 补修均已通过代码审核。M13 的 `ConversationView.tsx` 拆分仍属计划项，滚动保护继续有效。已删除依赖缺失脚本的旧 Windows Dream Skin 测试与对应 CI 入口。
- 已过代码审核的同根授权、员工排序、阶段与结果回传、具名模型参数、任务发送、项目日历和诊断记录均待原入口复验。优先核对旧 00 原链接、普通对话同根项目、具名任务原单、资料总结原记录、原反馈分支和真实跨设备读回。

## 2026-12-16 MCP 能力导航验收

**最后验证更新日期：2026-12-16。** 139 项真实 MCP 验收结果：[acceptance-results.tsv](../../work/acceptance-20261215/acceptance-results.tsv)。本轮达到 94 项、未达到 39 项、无法验收 6 项。已通过项下次直接复用本次验证结果，不再重复调用；未达到项按编号复验。群聊和 Dot 相关项按用户要求本次跳过；本人批准、驳回和确认类操作仍保留在本人界面。

## 当前计划

最高优先级：[对外助手接口（Muse · 00）](items/FEAT-025/item.md)。清单已确认，第一批开发与验证中；真实项目验收独立记录。

以下是仍需开发、验证或产品决策的事项，按建议交接顺序排列；具体开工顺序和产品取舍仍由用户确认，不因列入本表自动获得发布或重启授权。

| 顺序 | 条目 | 当前可执行范围 | 尚需确认或阻塞 |
| --- | --- | --- | --- |
| 1 | `FEAT-001` | 高频 `context_status` 请求风暴导致手机输入卡死的问题已完成源码修复、独立审核、受控发布和健康核对。 | 使用手机公网完成一次高频后台任务下的持续输入验收；[发图按钮样式](items/FEAT-003/item.md#image-controls)与聊天记录日期定位交互待确认。 |
| 2 | `FEAT-002` | 群聊普通消息已删除广播/否定词/默认接待与单问号旁路，改为 DeepSeek Flash Low 依据真实 roster、职责、引用和有限上下文选择一人、多人或全员；真实模型 9 场景和 8 个定向测试文件 81 项已完成，0 失败。 | 独立审核新版本后由前台发布；群共享历史与独立上下文见 [GROUP-CONTEXT-01](items/FEAT-002/item.md#group-context-01)，员工详情页重设计仍待确认。 |
| 3 | `FEAT-015` | 对话自然语言生图、连续改图和“增加边框”工具已有实现。 | 批量模板、生图工作台、Artifact 登记和定时任务的优先范围。 |
| 4 | `FEAT-006` | 固定公网入口与访问控制可用。 | 公网图片上传仍明显慢于本机，需要网络线路或上传方案。 |
| 5 | `FEAT-009` | 前后端受控发布、定时检查、恢复和回退已有实现。 | 没有可用 DeepSeek 渠道时应严格停止还是降级启动，尚未确认。 |
| 6 | `BUG-025` | Cloudflare 官方账号连接和共享工具已有实现，等待真实授权使用。 | 桌面浏览器与可见桌面的点击、输入仍待真实验收。 |

<a id="review-20261212"></a>
### 2026-12-12 · 当天十项反馈的建议讨论顺序

按共用文件和操作分批，批内先处理较小改动。产品定义、证据和验收在链接指向的原条目维护。

| 批次 | 原编号与需求入口 | 一起核对的范围 |
| --- | --- | --- |
| 1 | [9 图片按钮](items/FEAT-003/item.md#image-controls) | 单聊和群聊共用附件预览，大图操作另有入口。 |
| 2 | [1 话题开合](items/FEAT-001/对话详情.md#detail-expanded)、[8 日结分类与主次](items/FEAT-001/对话详情.md#detail-daily) | 共用 StatusPanel.tsx、panel.css，分别验收单话题与多事项日结。 |
| 3 | [7 在用配置直接修改默认模型](items/FEAT-022/item.md#edit-active-model) | 共用 ChannelManager.tsx、system-routes.mjs，分开核对查询、测试和保存。 |
| 4 | [2 列表时间、摘要、缓存同步](items/FEAT-001/从链接进入到最新内容.md#list-sync)、[3 历史分页、排序、去重](items/FEAT-001/从链接进入到最新内容.md#history-merge) | 用同一份正文和消息编号对照列表及已读历史。 |
| 5 | [6 前台沟通与后台开发](items/FEAT-002/员工派工与回传.md#handoff-06)、[4 明确重启与任务恢复](items/FEAT-009/item.md#restart-resume) | 从同一任务的建单、重启、续办查到原对话收到一次结果。 |
| 6 | [10 对标飞书统一视觉](items/FEAT-027/item.md) | 列表行与第 4 批交叉。先看消息列表、头像侧栏和对话页的同宽对比图。 |
| 后排调研 | [5 单账号凭证查询全部分组](items/FEAT-022/item.md#refresh-configurations) | 刷新改造暂缓，先验证用户实际查询结果。 |

## 当前进行中

- `PM-004`：持续维护用户原话、澄清和需求表；本次整理见其更新记录。

## 交接前验证基线

2026-11-11 对 `develop / c92c3d8` 加当前工作区改动执行了完整检查：

- `windows/tests`：560 项，547 通过、12 失败、1 跳过。失败集中在历史读取回退、模型配置元数据、跨渠道会话、心拍提示词、图片尺寸参数及测试环境缺件。
- `ui-feishu/validation`：141 项，131 通过、9 失败、1 跳过。9 项来自未启动的固定测试服务或缺少隔离环境变量，不能据此判定产品回归；也尚未取得完整 UI 通过结果。
- TypeScript `--noEmit`、项目管理定向测试 5/5、37 个条目来源检查和文档链接检查均通过。
- 详细失败清单见 `work/requirements-audit-20261111/verification.md`。接手开发前应先确认这些失败是正式行为变化、旧测试预期还是测试环境问题，不应把当前测试集描述为全绿。

## 条目目录

以下覆盖全部39个现有条目；其中3个旧日期编号（BUG-20260926-01、BUG-20260927-01、RESEARCH-20260925-01）仅通过文档链接查阅，现有面板读取其余36项；名称链接用于阅读，文件夹列保留面板读取格式。状态、优先级和更新时间仍以各item.md为单一来源，不在索引重复维护。旧记录保留，未因本次整理改判功能已完成。

| 条目编号 | 名称 | 类型 | 分类 | 文件夹 | 排序 |
| --- | --- | --- | --- | --- | --- |
| `PM-001` | [独立项目管理系统](items/PM-001/item.md) | `feature` | `development` | `items/PM-001/` | 1 |
| `PM-004` | [用户原话与澄清的持续维护](items/PM-004/item.md) | `maintenance` | `maintenance` | `items/PM-004/` | 2 |
| `PM-002` | [现有实现功能介绍同步](items/PM-002/item.md) | `maintenance` | `maintenance` | `items/PM-002/` | 3 |
| `RESEARCH-001` | [项目文件功能与模块交叉关系调研结果](items/RESEARCH-001/item.md) | `research` | `research` | `items/RESEARCH-001/` | 4 |
| `RESEARCH-002` | [核心运行链路、实时状态与项目数据源调研](items/RESEARCH-002/item.md) | `research` | `research` | `items/RESEARCH-002/` | 5 |
| `RESEARCH-003` | [文档分支内容迁移与归档核对](items/RESEARCH-003/item.md) | `research` | `research` | `items/RESEARCH-003/` | 6 |
| `RESEARCH-005` | [Negus 全系统日志与用户原文提取调研](items/RESEARCH-005/item.md) | `research` | `research` | `items/RESEARCH-005/` | 7 |
| `FEAT-001` | [单人 Codex Web 对话与控制](items/FEAT-001/item.md) | `feature` | `development` | `items/FEAT-001/` | 8 |
| `FEAT-002` | [项目群聊与多 Agent 协作](items/FEAT-002/item.md) | `feature` | `development` | `items/FEAT-002/` | 9 |
| `FEAT-003` | [附件与对话内容渲染](items/FEAT-003/item.md) | `feature` | `development` | `items/FEAT-003/` | 10 |
| `FEAT-004` | [PWA、设备身份与移动/平板入口](items/FEAT-004/item.md) | `feature` | `delivery` | `items/FEAT-004/` | 11 |
| `FEAT-005` | [Desktop/Web 连续性与同任务提示](items/FEAT-005/item.md) | `research` | `research` | `items/FEAT-005/` | 12 |
| `FEAT-006` | [固定公网入口与正式访问控制](items/FEAT-006/item.md) | `maintenance` | `maintenance` | `items/FEAT-006/` | 13 |
| `FEAT-007` | [Agent 交付物生成、预览与版本管理](items/FEAT-007/item.md) | `delivery` | `delivery` | `items/FEAT-007/` | 14 |
| `FEAT-008` | [HTML 网页生成与 PDF 双文件交付](items/FEAT-008/item.md) | `delivery` | `delivery` | `items/FEAT-008/` | 15 |
| `FEAT-009` | [原开发电脑远程运行、开发与应急恢复](items/FEAT-009/item.md) | `feature` | `development` | `items/FEAT-009/` | 16 |
| `FEAT-011` | [浮生云算用量监控](items/FEAT-011/item.md) | `feature` | `development` | `items/FEAT-011/` | 17 |
| `FEAT-015` | [自然语言生图与自动化工作台](items/FEAT-015/item.md) | `feature` | `development` | `items/FEAT-015/` | 18 |
| `FEAT-016` | [项目统一更名为 negus](items/FEAT-016/item.md) | `feature` | `maintenance` | `items/FEAT-016/` | 19 |
| `PM-003` | [文档方向核对与核心入口精简](items/PM-003/item.md) | `maintenance` | `maintenance` | `items/PM-003/` | 20 |
| `BUG-025` | [演示前联网与电脑操控验证](items/BUG-025/item.md) | `bug` | `maintenance` | `items/BUG-025/` | 21 |
| `BUG-20260926-01` | [共享缓存与项目入口同步验收](items/BUG-20260926-01/item.md) | `bug` | `maintenance` | `items/BUG-20260926-01/` | 22 |
| `BUG-20260927-01` | [历史状态延迟与任务初始化闪动](items/BUG-20260927-01/item.md) | `bug` | `maintenance` | `items/BUG-20260927-01/` | 23 |
| `FEAT-012` | [消息内容快捷复制](items/FEAT-012/item.md) | `feature` | `development` | `items/FEAT-012/` | 24 |
| `FEAT-013` | [从当前消息分叉继续](items/FEAT-013/item.md) | `feature` | `development` | `items/FEAT-013/` | 25 |
| `FEAT-014` | [项目对话归档与恢复](items/FEAT-014/item.md) | `feature` | `development` | `items/FEAT-014/` | 26 |
| `FEAT-018` | [Codex 原生 Goal 目标模式入口](items/FEAT-018/item.md) | `feature` | `platform` | `items/FEAT-018/` | 27 |
| `RESEARCH-004` | [Codex Desktop 与 negus 同会话协作调研](items/RESEARCH-004/item.md) | `research` | `research` | `items/RESEARCH-004/` | 28 |
| `RESEARCH-20260925-01` | [Grok Bot 产品与 Agent 管理及 Negus 最小改造调研](items/RESEARCH-20260925-01/item.md) | `research` | `research` | `items/RESEARCH-20260925-01/` | 29 |
| `FEAT-017` | [多业务项目与 Codex 会话归类](items/FEAT-017/item.md) | `feature` | `development` | `items/FEAT-017/` | 30 |
| `FEAT-019` | [项目面板单项目经理 AI 入口](items/FEAT-019/item.md) | `feature` | `development` | `items/FEAT-019/` | 31 |
| `FEAT-020` | [内测访问入口与共享链接](items/FEAT-020/item.md) | `feature` | `delivery` | `items/FEAT-020/` | 32 |
| `FEAT-021` | [项目记忆入口与可解释上下文边界](items/FEAT-021/item.md) | `feature` | `development` | `items/FEAT-021/` | 33 |
| `FEAT-022` | [CC Switch 共享渠道管理](items/FEAT-022/item.md) | `feature` | `development` | `items/FEAT-022/` | 34 |
| `FEAT-023` | [自定义桌面](items/FEAT-023/item.md) | `feature` | `development` | `items/FEAT-023/` | 35 |
| `FEAT-024` | [对话转发与公共摘要](items/FEAT-024/item.md) | `feature` | `development` | `items/FEAT-024/` | 36 |
| `FEAT-010` | [Orca 群聊执行运行时适配技术试验](items/FEAT-010/item.md) | `research` | `research` | `items/FEAT-010/` | 37 |
| `FEAT-025` | [对外助手接口（Muse · 00）](items/FEAT-025/item.md) | `feature` | `development` | `items/FEAT-025/` | 38 |
| `FEAT-026` | [全系统操作记录、运营分析与助手推荐](items/FEAT-026/item.md) | `feature` | `development` | `items/FEAT-026/` | 39 |
| `FEAT-027` | [前端视觉风格统一（对标飞书）](items/FEAT-027/item.md) | `feature` | `development` | `items/FEAT-027/` | 40 |
| `FEAT-028` | [Dot 个人助理](items/FEAT-028/item.md#dot) | `feature` | `development` | `items/FEAT-028/` | 41 |

## 历史排期（原目录，保留追溯）

以下沿用2026-09-29目录，已移出当前计划和进行中；不作为重新开发、发布或验收的授权。已完成调研仍可在条目目录查阅，完成状态见其原记录。

原计划：PM-001, RESEARCH-001, RESEARCH-002, RESEARCH-003, FEAT-001, FEAT-011, FEAT-005, FEAT-002, FEAT-015, FEAT-016, FEAT-009, FEAT-003, FEAT-007, FEAT-008。

原进行中：FEAT-006, FEAT-009, FEAT-015。

需要复盘时，读取相应条目的updates.md；仅存在专属复盘时再读process.md。用户原话与纠正不因整理删除，后续明确澄清优先于早期方案。
