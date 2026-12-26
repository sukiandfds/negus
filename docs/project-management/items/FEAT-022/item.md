---
id: FEAT-022
type: feature
title: CC Switch 共享渠道管理
category: development
priority: P1
status: handoff_pending
updated_at: 2026-12-12 16:01 +08:00
updated_by_type: employee
updated_by_id: 产品分析
source: docs/negus-knowledge/features/feature-records/FEAT-022-cc-switch-channels.md
related: [FEAT-001, FEAT-002, PM-004]
---

# CC Switch 共享渠道管理

## 用户原话

### 2026-12-24 对话输入框 → 切换配置与刷新模型目录

用户反馈 vip、焚决、astr 同时报“配置模型目录读取失败，请检查地址和网络”，要求“切配置的时候遇到这个问题，修复negus切换配置部分”。

配置管理的“刷新配置”、输入框的“刷新配置模型”和通用 MCP 的 `cfg_channel.channel_catalog_refresh` 共享目录读取逻辑。浮生云算直连时每个地址的连接等待从 250 毫秒延长至 2500 毫秒，保留原总时限和逐配置凭据。编辑页“查询模型”也使用同一读取逻辑。切换时只展示所选配置的模型，目录读取失败保留上次成功数据。

<a id="menu-local"></a>
### 2026-12-13 展开模型菜单（本次对话）

[用户原话](../FEAT-011/item.md)替代展开菜单时附带查询供应商倍率的行为。两版 ModelSettingsControl 展开时仅取本地配置，/api/model-channels?pricing=0 跳过公开价格及渠道倍率查询。验收覆盖切换配置、打开编辑配置和钱包刷新。

### 2026-12-12 对话框刷新后使用新模型（本轮对话）

用户原话：“现在 negus 对话框一直显示Model metadata for `gpt-6.3-astra` not found. Defaulting to fallback metadata; this can degrade performance and cause issues.” “那你快修复。”

延续 11 月刷新与运行目录的定义：输入框和配置管理刷新成功后，对新增模型同步可核实的运行能力；不改变供应商名单、已有自定义项和在途对话。验收以选用 6.3 后发送、收到回复且不产生上述警告为准。入口为 ModelSettingsControl、ChannelManager，涉及 model-provider-service.mjs、sync-model-catalog.mjs 和 remote-room-demo.mjs。

> “直接开发”

来源：功能档案“范围与基线”一节，2026-09-30 前后记录；未取得消息级标识。

<a id="refresh-configurations"></a>
### 配置管理 → 刷新配置

- 2026-12-12 15:54 用户原话：“第三项的第一点，先暂缓吧。你单独再安排一个后排任务，看一下能不能用一个账号及凭证去查询。只有我能查询了，才继续考虑这条路。”独立后排调研，按用户实际权限核对全部分组和模型覆盖，仅查询，待用户实查成功再讨论改造。

- 2026-12-12 普通对话 03:34 用户原话：“我点了刷新理应能查到所有配置，用的是通用的 key 啊？？？”03:37 追问：“这里不是应该要用一个通用 key 来查询吗？账号状态 key 之类的？”
- 12 月 12 日排查记录为四项中三项成功、一项返回 403。统一查询再按分组匹配是讨论方案。沿用下方 11 月刷新和下架规则。验收逐项核对真实分组结果、失败保留和输入框返回后的同一目录。
- 涉及文件：[ChannelManager.tsx](../../../../ui-feishu/shared/features/models/components/ChannelManager.tsx)、[modelCatalogRefresh.ts](../../../../ui-feishu/shared/features/models/data/modelCatalogRefresh.ts)、[system-routes.mjs](../../../../windows/server/routes/system-routes.mjs)、[model-provider-service.mjs](../../../../windows/server/model-provider-service.mjs)、[provider-model-catalog.mjs](../../../../windows/server/provider-model-catalog.mjs)。

<a id="edit-active-model"></a>
### 编辑配置 → 默认模型与测试模型

- 2026-12-12 技术研发对话 12:15 用户原话：“编辑配置部分切不了模型”。12:16 补充：“一直返回 503 错误”。[9 月 30 日有效规则](../../../negus-knowledge/features/feature-records/FEAT-022-cc-switch-channels.md)为在用配置复制后修改，测试只验证回复。原地保存默认模型当时为待讨论建议。
- 2026-12-12 15:54 用户原话：“然后第二点确实是要能要修改现在正在使用配置的默认模型才好。这个已经确定了”，“让风控加强对这一块的审核，不要影响到正常的使用。”仅默认模型替代 9 月 30 日在用配置须复制的限制。选择、测试、取消均不写入，保存后重新打开可见，新建且沿用该配置默认值时生效。保留已有会话选择和运行任务，其他字段仍受保护。独立复核保存失败、并发及实际收发。另见[派工默认配置](#negus-default-task)。
- 2026-12-12 16:01 用户澄清：“第一点同时修改情况比较少。”“程序保护的话，感觉不要增加额外的更多的赘余逻辑，而是把一个正常的逻辑给做好才对。”沿用原保存流程，仅写默认模型，区分写入结果和后续同步结果。并发复用已有校验，定向测试覆盖。
- 与[刷新配置](#refresh-configurations)共用 ChannelManager.tsx 和 system-routes.mjs。保存保护见 [cc-switch-config-service.mjs](../../../../windows/server/cc-switch-config-service.mjs)，测试请求见 [provider-probe.mjs](../../../../windows/server/provider-probe.mjs)。分别验收测试后的原默认值、保存后重新打开的值及下次实际选择。

- 2026-12-12 员工单聊首发复验（开发记录）：风控复现无成功历史、未选模型、同渠道目录 A/B、已保存默认 B 时发出 A。修正共享配置模型列表的默认标记；隔离 Chrome 从原输入框首发并在原会话收到回复，执行渠道与配置一致，实际模型 B。[实测输出](../../../../work/active-model-20261212/employee-first-result.txt)。未发布。

## 简短摘要

让 Negus 与本机 CC Switch 共用供应商、凭据和当前选择，同时保留双方各自正在使用的配置。

## 具体内容

用户在设置里查看、复制、编辑、测试和刷新共享配置；保存时沿用 CC Switch 数据库和备份，当前启用渠道受到保护。普通对话、员工和群聊使用同一模型路由能力；不支持 Responses 协议的渠道不伪装成可用。

## 预计效果

用户添加或切换一个配置后，Negus 与 CC Switch 看到相同供应商和模型，Key 不回显，失败时显示真实原因。

## 当前状态

共享数据库、配置编辑、模型刷新、默认模型和跨渠道会话恢复已有实现及大量定向验证；正式页面、真实供应商生成和部分手机流程仍待用户验收。

## 当前证据

- `docs/negus-knowledge/features/feature-records/FEAT-022-cc-switch-channels.md`
- `windows/server/cc-switch-config-service.mjs`
- `windows/server/model-provider-service.mjs`
- `windows/server/provider-conversation-store.mjs`

### 2026-11-18 更新 Sol 6.2 与 Astr 6.2 模型目录

用户原话：

> 更新一下模型选择列表，供应商反馈 6.2 sol 和 6.2 astr 已经可用

有效决定：向 vip、折扣和 astr 三个供应商目录实际读取可用模型后，仅加入供应商返回的模型。vip 与折扣加入 `gpt-6.2-sol`、`gpt-6.2-astra`；astr 专用渠道加入 `gpt-6.2-astra`。默认模型保持 `deepseek-flash`，现有模型和渠道顺序保留，新增模型列在同渠道旧版 GPT 模型之前。

用户操作变化：打开模型选择列表后，可以在 vip 和折扣渠道看到两个 6.2 模型，在 astr 渠道看到 `gpt-6.2-astra`；选择后沿用现有模型与推理强度选择流程。任务路由也能识别这些模型并按渠道可用性回退。

### 2026-11-21 VIP Sol 6.2 推理强度

本对话用户原话：「但是我点击刷新按钮，不是应该能获得最新正确内容吗？为什么我输入框的刷新按钮点击了和没有一样？」随后要求：「1分钟修好」。

输入框刷新更新供应商模型名单；Negus 启动时优先加载包含模型能力的 Negus 目录，不用桌面 CC Switch 的精简目录覆盖它。不改桌面配置或渠道默认值。验收：选 VIP，点刷新，选 Sol 6.2 和推理强度后发送，确认档位生效且不报模型元数据缺失。

### 2026-11-19 保存默认配置

用户原话：「暂时保留保存这一步吧」「我设置b，关a的状态什么事？」「那就是问题需要修复」。点保存时只更新默认选择，保留其他配置的隐藏状态。

### 2026-11-19 模型目录刷新一致性

用户原话：

> 直接修复用户明确指出的两个刷新问题。读 AGENTS.md、docs/project-management/items/FEAT-022/item.md、FEAT-001/item.md 对配置相关有效决定。输入框手动刷新成功后以本配置供应商最新可用目录为准，包括新增/下架、重复刷新、重载和实际发送路由，不能把旧预设及缓存拼回；失败保留上次成功数据，不新增用户已否决的失败提示。配置管理页和输入框消费同一份刷新后的配置数据，修复多个组件各存一份造成返回仍旧、并发旧结果覆盖；隔离验证从真实控件到结果及选用，不写真实配置或真实消息。保护在途任务和历史显示。只做这两个刷新修复，不改其他正在讨论的选项。

有效决定：供应商成功返回的模型目录是该配置的完整目录；保留仍存在模型的本地能力信息，但不把已下架模型与旧预设并集拼回。输入框刷新、配置管理页刷新和目录事件共用同一份前端目录资源，重复失效只应用最后结果。刷新失败继续使用上次成功目录。当前配置中已下架的选中模型不再出现在选择列表，空闲对话从同一配置的最新可用模型重新选用；历史消息和正在执行的任务保持原样。

用户操作变化：在输入框点刷新后，新模型可立即选择，下架模型不再出现；进入配置管理页刷新并返回后，输入框显示同一最新目录；刷新失败时列表保持上次成功结果；浏览器重载后仍沿用最后成功目录。发送前的模型设置请求和实际消息请求使用刷新后的选择。

实现入口：`ui-feishu/shared/features/models/data/modelCatalogRefresh.ts`、`modelCatalogCache.ts`、`components/ModelSettingsControl.tsx`、`components/ChannelManager.tsx`、`components/ModelSelect.tsx`、`model/modelDefaults.ts`、`hooks/useModels.ts`、`ui-feishu/src/usePageSnapshot.ts`、`ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts`、`windows/server/model-provider-service.mjs`。

验证：隔离浏览器从真实输入框和配置管理控件完成直接刷新、配置页刷新返回、失败保留、重载、历史显示、在途任务保持运行模型及完成后的下一轮选用，并核对隔离发送使用刷新后的模型；后端定向测试覆盖新增、下架、精确目录持久化、重启读取、失败保留和新增模型实际路由。结果 35 通过、0 失败、1 个平台跳过；TypeScript 与 `git diff --check` 通过。证据见 `work/model-catalog-refresh-20261119/verification.md`。本次不发布、不重启。

### 2026-11-19 配置重构与统一目录操作

来源为本轮维护任务及追加的质管预审和铅笔澄清。

> 范围：模型目录两个入口共源、成功完整替换、失败保留，配置无默认选首个，选定模型下架保留输入及引用提示换模型不自动替换；空目录成功只用一个弹窗列出全部无模型配置一次确认删除，401提示密钥失效、超时按实际原因，不纳入删除。

> 当前Codex与ccswitch同配置只有一行，标注原文“ccswitch供codex使用中”。供应商公开分组倍率直接展示，vip为实时表值不硬编码、账号401不连累可读价表，不虚构其他分组。设默认保留保存步骤，只改默认选择不写归档。

> 修正清单：保留用户现有铅笔入口；点击它查看配置再返回，保留当时选好的配置、模型、等级与输入内容。请将此项列入实际控件验收。

本轮明确替代本条上一节的空闲对话自动换模型，以及最初清单中的去铅笔。没有默认时首次主动进入配置选择目录首个。已选模型下架时继续显示其身份并提示换模型，输入、引用和附件保留。只有成功的空目录进入同一个确认弹窗，按真实归属显示和保护，确认后按当时的配置版本和实际目录复查。公开 `vip 0.12` 是预审读取的供应商值，界面跟随公开表。普通对话发送及员工边界分别见 FEAT-001、FEAT-002。

验收记录见 [隔离验证](../../../../work/config-refactor-20261119/verification.md)。质管复验和发布由前台处理。

#### 质管复验补修

用户要求「统一供应商成功判定，业务失败不得覆盖目录或产生可删除凭证；共享配置在直连请求与原生使用期间的删除保护，释放后允许删除并核对竞态」。HTTP 200 仍须通过供应商业务状态和目录格式校验，初次刷新与删除复查共用判定。直连响应读取结束释放占用。原生当前配置和已取得的原生客户端按真实使用状态保护。详见 [补验](../../../../work/config-refactor-20261119/fix-verification.md)。

### 2026-11-20 历史最后成功配置名称与模型

本轮用户原话：「显示最后一次成功发送的配置名称+模型随最新正文更新，历史上旧渠道已删也能显示，失败或草稿不覆盖；发送时检查选中配置，失败不唤醒，保留输入及附件可重试。」

有效决定补充既有草稿/成功设置分离：成功完成保存配置展示名称、来源ID和模型；旧名称用持久记录及保留的本地展示元数据，不为展示读取凭据。跨配置副本沿用原成功来源直到新发送成功，失败及草稿不覆盖。已有详情区域展示成功名称与模型，不改变收起选择器。实际控件A成功、B失败、重载及附件重试通过；详情见 [FEAT-001验收记录](../../../../work/history-readonly-20261120/verification.md)。工作区候选交前台独立验收，运行服务保留原发布版本。

2026-11-23：「模型」旁点开智力榜，「配置」旁点开今日账户用量，删除对话详情原入口。智力榜以网站公布的数据为准，模型、档位和分数同一次读取；打开先显示上次结果，再后台核对，只替换变化的榜单。

2026-11-26 用户澄清：「我们的智力面板，每个模型一行，如果思考等级太多就两行展示。」「每个模型用不同的颜色突出。」「模型列表用版本号区分。比如6.2一部分，6.1一部分，6一部分。」「可以一键展示所有当前版本号的模型。」榜单按版本分区，版本按钮展示该版本全部模型，保留「全部」和单模型筛选；数据来源和更新规则照旧。

### 2026-11-26 全部对话默认模型（开发中）

用户原话：“默认模型应该是：1.对话或者员工上次最后成功回复的模型。2. 新对话则是我们有用户选择的negus默认模型。取消输入框‘所选模型已下架，请换一个模型’这部分的其他类似提示的代码。” “取消11月10日员工/未指定模型固定DeepSeek规则，保留明确选择，失败发送不改成功记录，无成功历史取用户默认；不改用户选择的全局值。不删除真实执行错误。” 补充：“不只是技术研发，所有对话都是这个要求。沿用上一单规则，按实际入口覆盖普通、所有员工、项目、后台任务对话以及群聊各发言员工；不要给整个群统一模型。” 本条替代此前固定 DeepSeek 默认与下架拦截决定；显式选择及真实执行错误保留。

当前工作区候选未完成：输入框和路由移除目录拦截，员工默认来源改读用户设置；群聊和后台任务成功记录及全部真实入口仍需补齐验证。Honcho 待审工作区改动阻止完整发布；未上线。不得据局部测试判定全部入口完成。

<a id="negus-default-task"></a>

### Negus 默认配置 → 未指定模型的新后台任务

- **序号：** MODEL-DEFAULT-TASK-01，需求已确认，运行路由已实现，12-12 保存同步修复待发布。
- **功能入口：** 配置管理 → 保存默认配置；随后交办一个新的后台任务。
- **前端文件：** [ChannelManager.tsx](../../../../ui-feishu/shared/features/models/components/ChannelManager.tsx)（设置入口）；派工也可由助手发起，无需打开此页面。
- **用户原话：** “策略应该是首先遵循用户的指令，用户没有指令的话，应该暂时用Negus的默认模型才对。”“至于这个默认模型的话，我们到时候改成什么，默认模型就应该是什么。”
- **原话日期：** 2026-11-29。替代 [PM-004 的 11-18 决定](../PM-004/item.md)中“后台任务首选 DeepSeek Flash High”和单独维护派工默认模型的部分。保留既有渠道回退及实际执行记录。上方 11-26 已有对话最后成功选择的规则不变。
- **产品预期体验：** 用户指定的模型优先；未指定时，新任务按当时保存的 Negus 默认配置执行。保存 B 后，下一项未指定任务自动用 B；不重写已启动任务。
- **产品逻辑流程：** 派工时解析用户显式选择；缺省起点取设置页保存的渠道、模型、强度，不把具体模型名称当默认规则。首选不可用再沿已有派工回退，并记录原因。复制对话是独立操作：创建后只读历史，不应靠派工路由恢复；首次发送才使用输入框选择。
- **涉及文件：** [model-defaults-store.mjs](../../../../windows/server/model-defaults-store.mjs) 与 [system-routes.mjs](../../../../windows/server/routes/system-routes.mjs) 是已有保存和读取入口；[model-policy.mjs](../../../../windows/server/background-tasks/model-policy.mjs) 的 backgroundTaskRoute、employeeTaskRoute、selectTaskRoute 共用派工候选选择；[service.mjs](../../../../windows/server/background-tasks/service.mjs)、[employee-task-extension.mjs](../../../../ui-feishu/server/employee-task-extension.mjs)、[group-task-service.mjs](../../../../ui-feishu/server/group-task-service.mjs) 是派工入口。[provider-conversation-store.mjs](../../../../windows/server/provider-conversation-store.mjs) 另在普通新建和复制使用派工路由。
- **最后代码更新日期：** 2026-12-12（保存默认模型同步，见文末）。
- **助手检查代码评价（2026-11-29）：** 当前派工策略要求自己的 defaultModel 和 reasoningEffort；运行配置和内置模板均指定 deepseek-flash，与用户保存的默认选择独立。改法：派工读取现有默认设置存储，将结果交给已有候选选择，移除策略及模板对第二份默认值的依赖。群聊内部选发言人另有专项定义，不等同于发言员工或用户派工。
- **用户体验评价（2026-11-29）：** 用户明确要求取消临时 DeepSeek 优先；没有新规则已生效的体验证据。

**验收：** 隔离环境从配置管理保存 A，交办无模型指令的任务，核对实际启动记录；保存 B，重复操作应为 B；默认仍为 B 时显式指定 A 应为 A。此前启动的任务记录不变，发生回退时能查到原因。

**2026-11-29 · 无默认配置的边界（用户确认）：** “我建议不自动选”“宁可不要提示，也不要在乱七八糟的地方出现一个提示”。实际交办时既未指定模型、也没有保存的 Negus 默认模型：不自动选候选、不启动任务。与首选模型不可用时的回退分开。展示规则见[系统提示 SYS-04](../FEAT-001/对话框—系统提示.md#sys-04)。验收核对没有任务启动，没有新增提示位置；单纯打开副本查看历史不触发派工提示。本条待实现。

**2026-11-29 实现与验收：** 未指定任务读取当次保存的 Negus 默认配置；显式指定优先，无默认不自动选。新副本保留原生历史格式，首次发送才绑定目标模型。隔离浏览器实际操作“复制 → 创建 → 旧消息可见 → 同一副本首次发送”通过，后端样本重开未启动模型、同一回复只出现一次；相关 61 项定向测试通过。未回填既有副本。候选快照 1795965214728-b0ddd030，空闲发布作业 1795965283061-20975，尚待核对生效。

**2026-12-02 用户澄清与本次实现：** 用户原话：“不合适。按我说的来。这两个你让技术根据需求表去开发。开发完上线。记得更新需求表。”本次确认继续沿用本条 11-29 有效定义：显式模型优先，未指定时读取已保存的 Negus 默认配置；两者皆无时不选、不启动，系统提示只复用已有时间线错误位置；首选不可用仍沿已有渠道回退；查看副本历史不触发派工。补齐运行路由与无默认边界，保留复制只读历史和首次发送绑定。

**2026-12-02 验证与上线：** 定向模型路由测试 `windows/tests/background-task-model-policy.test.mjs` 通过 11/11，历史与复制相关 `windows/tests/provider-conversation-store.test.mjs` 及控制链路通过，包含显式模型、保存默认、无默认拒绝、渠道回退和副本只读。按 `develop` 完整工作区执行受控发布，线上版本与健康状态以维护作业回传为准。

### 2026-12-12 · 编辑当前默认配置后的新建与派工 · 产品分析

用户原话“我现在新建对话，默认的模型还是6.2。”“快点修好这个问题，快点快点快点，1分钟内赶紧修好。”沿用 11-29 默认选择及 12-12 15:54 编辑定义，纠正此前同渠道全局值保持旧模型的验收预期。编辑当前默认配置保存成功时同步其默认模型，首页新建及未指定模型的新派工按新值首发；非默认配置、显式选择、已成功历史、在途任务和原强度按原规则。核验保存、刷新、首页新建首发及无指定研发派工实际模型。复盘 MODEL-20261126-01。

**2026-12-12 技术研发 · 隔离验收通过，未发布。** [编辑配置](#edit-active-model)保存时由 cc-switch-config-service.mjs 返回变更模型，system-routes.mjs 复用 model-defaults-store.mjs 写队列，仅同步匹配的全局默认渠道，保留强度和隐藏项。ChannelManager.tsx 与 modelDefaults.ts 用保存回执更新缓存，丢弃保存前的旧读取。区分配置写入失败、全局同步失败和目录刷新失败。

[首页浏览器实测](https://github.com/sukiandfds/negus/blob/9c9c361df566deb7b8ede2b1287821fd4728c5e5/ui-feishu/validation/home-default-browser.test.mjs)从 A 编辑保存 B，首页“添加 → 新建对话”首发执行端收到 B，刷新后可见夹具回复；无指定 developer 的 routeForTask 同渠道选 B，未派真实任务。[原流程回归](https://github.com/sukiandfds/negus/blob/9c9c361df566deb7b8ede2b1287821fd4728c5e5/windows/tests/active-model-workflow.test.mjs)纠正全局 C 和派工 C 旧断言，核对历史、在途及显式选择；[保存测试](https://github.com/sukiandfds/negus/blob/9c9c361df566deb7b8ede2b1287821fd4728c5e5/windows/tests/model-defaults-store.test.mjs)覆盖非默认、并发和部分失败。合计 6/6，另通过 active-model-browser 两种场景。未改线上配置。

**2026-12-12 技术研发 · 独审 6a4f0ffb 补修。** 全局写入失败后，渠道为 B、全局为 A。ChannelManager 的“设为默认”按渠道和模型判断变化，重试提交渠道已保存的 B，沿用全局强度及原隐藏项。[隔离 Chrome 重试用例](https://github.com/sukiandfds/negus/blob/9c9c361df566deb7b8ede2b1287821fd4728c5e5/ui-feishu/validation/home-default-browser.test.mjs)注入一次全局文件写入失败，修前复现保存灰色，修后原菜单重选、保存、刷新重开为 B，无指定研发路由为 B，强度 medium、隐藏项不变。未发布。

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** 本机 model_list 28、channel_list 6、model_defaults_get 正常；conversation_model_set 实测生效（state=applied，next.effort=high），current/next.model 不带 :: 前缀而 lastSuccessfulSettings.model 带前缀。独立生产只读核对目录、默认值和渠道，显式选择 gpt-6.2-sol/xhigh。待从原控件核对在用配置保存后首发、全部刷新、同渠道收发和无指定默认路由。
- **后续代码审核：** M4 模型字段格式、M9 模型能力目录已通过代码审核，生产原入口待复验。
- **涉及文件：** windows/server/models/{model-provider-service,model-channels,model-defaults-store,model-provider-config,cc-switch-config-service,model-capabilities}.mjs；windows/server/external-assistant/{model-tools,system-tools}.mjs；ui-feishu/shared/features/models/*；网页 ChannelManager.tsx、modelCatalogRefresh.ts、modelDefaults.ts；MCP external-assistant/model-tools.mjs 与 system-tools.mjs；共用 models 下的默认配置、目录及 http/system-routes.mjs。
- **共用与差异：** MCP model/channel 工具通过 invoke() 调 /api/model-channels 与 /api/session/model。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
- **底稿：** [第二批-MCP只读.json](../../../../work/quality-audit-20261214/第二批-MCP只读.json) · [首批-MCP.json](../../../../work/quality-audit-20261214/首批-MCP.json)

<a id="balance-config-disappear"></a>

## 2026-12-14 · 已知问题：DeepSeek 余额耗尽后整组配置消失

- 2026-12-16 用户要求“删掉傻逼代码快点！一分钟之内！”。删除 402 导致的持久停用和配置隐藏，失败原因留在原提交。原渠道重试以新请求为准。共用 model-execution-records、model-provider-service、model-channels。网页配置接口与 MCP channel_list、message_list 隔离回归已通过，待在手机原配置弹窗核对 DeepSeek 可见并用原对话实际收发。复盘 MODEL-20261214-03。


- **用户原话：** “记录已知问题。刚才 DeepSeek 余额用完，结果 DeepSeek 整个配置都消失了，导致我无法继续，气死我了，这是 sss 级的傻逼问题！！”
- **原话日期：** 2026-12-14。
- **现状（用户看到）：** 余额耗尽后 DeepSeek 整个配置从界面消失，用户被卡住，继续不了。
- **当前处理：** 已按用户要求登记为已知问题，未修复；与 MODEL-20261214-02 的恢复修复分开记录。
- **待确认预期：** 余额耗尽时保留 DeepSeek 配置并标明停用原因，让用户能继续使用其他配置；余额恢复后原配置恢复可用。具体交互待用户确认。
- **助手检查代码评价：** 2026-12-14，按用户要求先登记，未查代码。
- **用户体验评价：** 2026-12-14，用户反馈为 sss 级阻断问题。


## 2026-12-16 OpenKodo DeepSeek V4.1 Flash 1214
新对话选该模型发 hi，原生目录缺项时回退到 258400。仅补该模型元数据，按供应商 /v1/models 设置 1000000 上下文、工具调用和 none/low/high/max。用 conversation_model_get、message_submit、message_list 和 context_get 对照回复与窗口。渠道表仅有一个已配置项。
校正后实测 hi 收到回复耗时 57.959 秒，context_get 返回有效窗口 950000。

## 2026-12-17 OpenKodo Lite 对话首字延迟
用户反馈「我开了 OpenKodo Lite 但是首字超慢」。对话运行进程原先将全部供应商强制直连，OpenKodo 直连 4 次中有 1 次在 45 秒超时。现由 windows/server/execution/codex-launch.mjs 对 api.openkodo.ai 沿用系统网络设置，fushengyunsuan.cn 等其他供应商继续直连。
助手验收：网页普通对话与 MCP 使用同一运行进程。新版本通过 conversation_create、message_submit、message_list 和 assistant_latency_list 复测 1214，三次从接收到正文推送分别为 3153、3430、3969 毫秒，均回复 OK。原长对话重启续办后首次正文推送为 9991 毫秒。

## 2026-12-26 OpenKodo 全分组恢复直连

用户原话「openkodo 的分组好像走代理用不了了，你先恢复成不走代理可以吗」。替代 2026-12-17 对话跟随系统代理的处理。所有 OpenKodo 分组复用 HTTPS 供应商的 NO_PROXY 和 no_proxy，目标归纳及共用 Responses 调用移除代理优先和连接失败后的代理回退，保留响应超时反馈。设置中的渠道检测、目录查询和目标归纳复用现有直连 Agent，每个地址尝试 2500ms，总超时不变。飞鸟、系统代理、其他渠道、模型与凭据保持原样。

涉及 windows/server/execution/codex-launch.mjs、windows/server/models/model-provider-service.mjs、windows/server/status-panel/focus-model.mjs、windows/server/models/provider-model-catalog.mjs、windows/server/models/provider-probe.mjs。验收按对话实际路由、首字、完整回复及网页记录分别核对，HTTP 200 单独记录。
