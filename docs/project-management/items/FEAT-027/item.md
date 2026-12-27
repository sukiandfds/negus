---
id: FEAT-027
type: feature
title: Negus 前端视觉风格统一（对标飞书）
category: development
status: draft
updated_at: "2026-12-12 17:11 +08:00"
updated_by_type: employee
updated_by_id: 技术研发
---

# Negus 前端视觉风格统一（对标飞书）

**当前阶段：列表和详情的莫兰迪配色已确认并在本地正式控件实施，未提交、未发布。整体视觉其余部分仍在设计迭代。**

### 消息列表与对话详情 · 2026-12-12 · 更新人：技术研发

- 用户体验评价及决定：“前面这个图标比例做成1:1的，其他没有什么要调整的。开发吧”。指[详情确认图](../../../../output/morandi-review/white/detail.png)和[列表确认图](../../../../output/morandi-review/white/list.png)右侧；仅这两处替代此前“只做预览”的决定。下方保留原整体评价。
- 消息列表按类型与来源使用固定色，保留圆头像、来源文字、原有按钮和行布局。详情话题及逐事项日结按阶段取色，小标签白字，圆角正方形内的白图标居中。列表和详情共用 SmallTag.tsx、morandi.css；入口为 ConversationRows.tsx、ConversationOrigin.tsx、StatusPanel.tsx、WorkOutputs.tsx，尺寸沿用 style.css、panel.css 中各自的排版。
- 研发评价与最后代码更新（2026-12-12）：320 与 1280 px 浏览器，列表七行一级头像实测 40 × 40 px、半径 50%；普通桌面和员工窄屏从正式详情按钮进入，逐态核对同一长标题及产品推进两种阶段。底框 22 × 22 px、图标 14 × 14 px，两轴中心偏差 0。[列表对照](../../../../output/morandi-review/acceptance/列表对照.png) · [详情对照](../../../../output/morandi-review/acceptance/详情对照.png) · [分状态截图和实测数据](../../../../output/morandi-review/acceptance/)。

### 此前整体候选稿（保留原评价）

- **序号：** FEAT-027-01
- **功能入口：** 手机消息列表 → 点击用户头像打开原功能侧栏；从列表进入对话查看消息和卡片。三处作为首批视觉对照，整体目标是统一前端风格。
- **前端文件：** ui-feishu/src/components/ConversationRows.tsx、ConversationList.tsx、AppRail.tsx；对话页 ui-feishu/shared/features/conversations/components/ConversationView.tsx。
- **用户原话：** “目前我们的前端样式，整体布局我还比较满意。但是整体的设计风格不够统一，有设计感。” “而且这样改字好挤啊 你又没有和我的截图并排对比” “把飞书的各种字体，行距，设计，都努力对齐，做完才找我审核。”
- **原话日期：** 2026-12-12；当天最终评价见下。
- **产品预期体验：** 保留原布局和功能。头像打开原侧栏；员工、对话类型和来源可辨，文字舒展。审核直接在手机看截图，无需打开 HTML。
- **产品逻辑流程：** 在独立副本上调整 → 用用户提供的安卓飞书实截图，与同宽 Negus 成图逐页并排 → 打开最终成图检查文字、间距、截断及入口 → 用户审核。未通过则保留版本继续调整。
- **涉及文件：** ui-feishu/shared/styles/tokens.css、ui-feishu/src/style.css 及上述共用组件为后续候选范围；不改缓存、滚动、任务逻辑。本轮仅有预览与归档。
- **最后代码更新日期：** 本需求未修改正式前端，无发布日期。
- **助手检查代码评价（2026-12-12）：** 已核对原侧栏菜单来源。早期预览漏项，后续虽有菜单节点但截图只见图标；最新候选已恢复可见文案、原有灰置项、自制插件与设置。三页已出图；这是演示数据和视觉验证，不是正式功能验收。
- **用户体验评价（2026-12-12）：** “我对整体效果不满意。之后还要继续调整。” 此评价取代任何将本轮预览视为通过的判断；未指定新的字号、颜色或行高。

**当天成果：** [消息列表](evidence/2026-12-12/android-review/list.png) · [头像侧栏](evidence/2026-12-12/android-review/drawer.png) · [对话页](evidence/2026-12-12/android-review/chat.png)。左侧均为用户提供的飞书实截图，右侧为候选稿。[迭代记录](updates.md)。

<a id="employee-identity"></a>

### 消息列表 → 全部、员工、后台 → 员工头像与摘要署名

**2026-12-13 · 本机精简版，Codex 对话截图。** 用户原话“为什么图标不一样？我不是说了要共用吗？？？？/”。同一员工的列表、单聊、后台任务和群聊消息共用头像组件，按实际发言人选图案与底色。此前只统一列表和对话标题的范围由本条补全。截图中的「资料总结」使用书本，Codex-local 按外部助手身份显示。精简版入口为 `ui-feishu/shared/components/Avatar.tsx`、`ConversationView.tsx`、`MessageTimeline.tsx` 和 `src/ChatSkin.tsx`。

- **序号：** FEAT-027-IDENTITY，产品分析，2026-12-12 17:52。17:58 已确认直接开发，原话见下。
- **功能入口：** 消息 → 全部、员工、后台，同一员工主聊与任务行。
- **前端文件：** ui-feishu/src/FeishuApp.tsx、components/ConversationList.tsx、components/ConversationRows.tsx、components/Avatar.tsx、components/morandi.css（后四项相对 src）。
- **用户原话：** “我们对话的摘要显示的不是最后的助手员工们的名字，而是只是显示一个助手的简称。”“普通的员工对话也要显示助手的名称在摘要里面呢？是不是更好？”“不同的员工，请你换一个不同的头像，方便我区分。然后后台任务里面也是。”
- **原话日期：** 2026-12-12。本条替代同日按类型、来源给员工头像统一上色的部分。来源仍用标签区分，沿用圆形、莫兰迪底色与白图标。
- **产品预期体验：** 同一员工跨入口同图同色，不同员工以不同图案和底色区分。任务标题下显示“技术研发：已完成修复”；主聊标题已经是“技术研发”时直接显示“已完成修复”。本人发言显示“我：…”，其他作者保留真实署名。
- **产品逻辑流程：** 头像按执行员工稳定 ID 共用映射。摘要只取原有最近可见正文，优先真实作者名；通用助手身份仅在能确认该员工发言时解析为员工名。派工人、执行人和最后作者分别判断，身份不明保留通用称谓。按作者身份判断是否省略重复署名。运行状态仍优先，正文和同源缓存复用展示规则，旧纯文本缓存缺身份时待正文恢复，禁止猜测或替换正文内的“助手：”。
- **涉及文件：** ui-feishu/src/conversationDirectory.ts、taskNotice.ts、usePageSnapshot.ts，ui-feishu/shared/shared/presentation/avatarColor.ts。关联 FEAT-001 列表同步。17:58 确认跳过预览，正式列表控件验收覆盖两位员工、跨员工派工、本人最后发言、附件、冷启与恢复、状态结束及无员工项目行，核对头像、署名和绿点。
- **最后代码更新日期：** 2026-12-12 已在 develop 实施，未发布。
- **助手检查代码评价（2026-12-12）：** 全部、员工和后台共用员工 ID 头像与正文作者解析。新缓存分开保存署名字段与摘要文字，旧纯文本等正文恢复后更新。定向验收见 [实施记录](updates.md#employee-identity-implementation)。
- **用户体验评价（2026-12-12）：** 同一员工在主聊和后台看起来不同，不同员工又难以区分，任务摘要只见“助手”。

**2026-12-12 17:58 · 产品分析 · 本项确认。** 用户原话“这个小功能就不用给我预览了吧？直接快速完成开发就好了。快速弄好，然后重启上线我们已修改的东西。”替代本条待预览确认与并排预览步骤。直接实施上述署名方案，产品灰紫灯泡、研发灰蓝代码、质量灰绿盾牌、运营灰橙仪表盘。用正式控件验收后统一重启发布。

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** 首批静态核对组件。隔离网页实际点击“全部／员工／后台”，七个员工的头像、派工人与执行人摘要、附件和本人署名、既有摘要冷启、状态结束恢复及任务正文头像均实测。生产外观与完整手机设计未验；群聊和 Dot 未测。此前设计结论保留。
- **涉及文件：** ui-feishu/shared/styles/tokens.css；ui-feishu/src/style.css；ui-feishu/shared/components/{SmallTag.tsx,morandi.css,Avatar.tsx}；ui-feishu/shared/features/project-directory/components/{ConversationList.tsx,ConversationRows.tsx}；ui-feishu/shared/features/status-panel/StatusPanel.tsx；网页 shared/components/Avatar.tsx、project-directory/components/ConversationRows.tsx、conversations/components/ConversationView.tsx 与 model/taskNotice.ts；MCP external-assistant/history-tools.mjs 读取与网页同源的作者字段，共用 conversations/routes/conversation-history-routes.mjs。
- **共用与差异：** 网页复用列表、详情、头像与标签组件，署名与 MCP 共用消息作者字段。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
- **底稿：** [employee-browser-resumed/result.json](../../../../work/quality-audit-20261214/employee-browser-resumed/result.json) · [隔离-列表员工身份-末步.log](../../../../work/quality-audit-20261214/隔离-列表员工身份-末步.log)

### 2026-12-25 · 消息主页和对话页预览范围
用户体验评价：“我建议是这些页你先别动，看好我们消息列表为主的主页和对话页先”。本轮只预览两页。设置等页面保留入口位置，不输出替代设计。
研发核验：output/theme-preview-1225/Negus-Messages.html 已移除额外页面的简化面板。手机宽度点击范围外入口仍在原页，消息列表可进入示例对话，目标预览由样稿工具栏切换。未修改正式业务页面。

### 2026-12-25 · 消息列表及对话页正式实施
- 用户原话“你直接做一版然后上线给我看吧。”替代同日仅预览的限制，范围仍为消息列表和对话页。按 output/negus-polish/Negus.html 微调。首页、对话、列表标题分别 18、16、15px，摘要与分类 13px，正文 15px、行高 1.6。自然字距、统一导航高度。
- 点击或横滑全部、员工、项目、后台时，列表和分类背景同方向跟手切换，纵滚、撤回、菜单和归档保持。进退方向相反，发送图文平滑衔接，按住回底按钮横坐标不变，遵循减少动态效果。
- 沿用 FeishuApp、ConversationList、useConversationRoster、ConversationView、ContentRenderer 和原会话查询、消息发送 MCP。切换分类只改变本地视图。目标见 FOCUS-20261225-01。
- 2026-12-25 前台复验。320、390 宽同一长标题从列表进入对话，顶部 140/138px，展开目标正文保持 138px。回底按钮按住中心 160/195，桌面 888，松开回底。实测触摸分类切换、纵向不切换及图文历史回复。证据 /tmp/negus-refine.6If5Ox/。

### 2026-12-25 · 消息列表 → 功能菜单与全站圆角

- **序号：** RAIL-20261225-01
- **功能入口：** 手机消息列表左上菜单、桌面左栏，设置上方主题选择。全站圆角随主题加载，属于显示样式。主题使用 workspace_personal 的 workspace_preference_get / set（theme）。
- **前端文件：** ui-feishu/src/AppRail.tsx、rail.css、FeishuApp.tsx、style.css，shared/styles/tokens.css、controls.css、global.css，shared/features/settings/ThemeChoices.tsx。
- **用户原话：** “重新设计好吧。还有现在各个页面，每个部分的圆角都不一样，按钮，头像，对话框，气泡，等等等等，是专门设计不一样的圆角弧度吗？”后续“那你统一好圆角规范吧。头像不要圆形。”
- **原话日期：** 2026-12-25。后一句替代同日只核查全站和头像正圆的方案，覆盖 12 月 12 日“保留圆头像”。在线状态仍沿用 CHAT-LIST-RUNNING-01。
- **产品预期体验：** 菜单与头像、名称同排，无工作空间箭头。头像右下角显示连接状态。可用入口保留，自制插件为标题，直接显示插件。“更多功能”展开八个未接入项。中段滚动，设置和三档主题固定，手机保留底栏。只在进入功能或设置时关闭抽屉，切换桌面布局时收起。沿用主题非线性动效与减少动态效果。
- **产品逻辑流程：** 标签 6px、按钮和菜单项 10px、卡片 14px、气泡 16px、输入框和弹窗 20px。气泡靠发言人一角 6px，贴底弹窗底边保持直角。头像 25%，图片沿用头像圆角，默认头像和图标同规。状态点正圆、允许越出头像。保留工作台自选圆形区域、进度线等特殊图形。两个主题入口共用 ThemeChoices 和原偏好，服务端按版本保存和广播。
- **涉及文件：** shared/components、shared/features 下相关 CSS、negus-plugins/image-border/frontend/BorderToolPage.module.css。业务沿用 useWorkspacePreference.ts、windows/server/external-assistant/desktop-tools.mjs、desktop/workspace.mjs。实际清单见本次前端发布 changes。
- **最后代码更新日期：** 2026-12-25。
- **助手检查代码评价：** 2026-12-25，Chrome 320×480、390×568、960×540、1280×720，真实服务。浅深模式实点普通、员工和群聊及详情、分享、插件和设置。列表标签 6、按钮 10、主题卡 14、气泡主体 16、输入及弹窗上角 20，头像 25%、点 50%。部分 /api/session 请求返回 403“无权读取该项目的对话”，只记录可见内容。设置页无单独的头像控件，未遇到真实图片头像。证据 work/rail-1eae/。
- **用户体验评价：** 2026-12-25，以上为实施前反馈与最新决定，改后待用户体验。

#### 2026-12-25 · RAIL-20261225-01 正式版复验

从 feishu-my2y8b9i 受控重建至 feishu-my2yul39，作业 8f49da5e-3843-4221-827e-7f82c0413685，published，服务 ready，后端启动时间保持 2026-12-25T11:34:28.547Z。未重启后端、未强制刷新浏览器。维护清单 changes 记录 ui-feishu 新增 2、修改 37、删除 0。前端重建的源码清单只替换 ui-feishu，另有 negus-plugins/image-border/frontend/BorderToolPage.module.css 未列入变化，四档正式页面“增加边框”实测卡片 14px、上传按钮 10px、标签 6px、选择框 20px。

证据 work/rail-1eae/ 下 release-evidence.json、publish.log、production-pages.log、production-rail.log、plugin-live.log、resize-live.log、tap.log、read.log。实点“更多功能”滚至末项，设置位置不变，320 / 390 / 1280 / 960 宽滚动距离分别 363 / 275 / 97 / 300px。960 宽减少动态效果时实测 0.001ms。打开手机抽屉拉宽到 960 / 1280 再回 390，每步仅一个导航且可用。正式版 320 宽触摸深色、保持打开、刷新、MCP 读回 revision 6，恢复原偏好跟随系统后 MCP 读回 revision 7，网页侧栏和设置一致。

<a id="chat-header-1225"></a>
### 2026-12-25 · 手机消息列表行距及普通、员工对话顶部
- **序号：** CHAT-HEADER-20261225-01
- **功能入口：** 消息列表 → 普通或员工对话 → 标题、头像、更多、消息、文件、目标、活动。
- **前端文件：** ui-feishu/src/style.css、shared/features/project-directory/components/ConversationRows.tsx、shared/features/conversations/components/{ChatHeader,ChatWorkspace,WorkspaceActions,ConversationView}.tsx。
- **用户原话：** “一起改好我看看”。追加“按你说的改一下试一下一会一起上线”。
- **原话日期：** 2026-12-25。同批替代原顶部操作布局和手机普通两行 83px 间距，保留原字号和群聊独有操作。
- **产品预期体验：** 手机普通两行含间距 72px，头像 40px，长内容和展开子项按内容增高。首行返回、头像、可点开全名的标题、更多菜单，来源随状态显示。第二行消息和文件下划线选中，保留文件计数，右侧浅底目标和活动。移除未接入云文档和加号。当前对话运行时活动图标轻微呼吸，减少动态效果时静止。
- **产品逻辑流程：** 显隐按浏览器内对话保存，默认显示。文件页切回消息保留阅读位置。活动复用详情。仅调整网页展示，通用 MCP 仍由 conv_context 的 focus_get、focus_update 和 conv_session 的 conversation_details 访问共用数据，显隐不提交业务变更。
- **涉及文件：** shared/features/status-panel/{StatusPanel.tsx,focus/FocusControl.tsx}，沿用 DropdownMenu、panelCache、useFocus 和原文件数据。
- **最后代码更新日期：** 2026-12-25。
- **助手检查代码评价：** 2026-12-25。线上基线 feishu-my2yul39。384×789 列表 583px，普通行起点差 83→72，完整 7→8 条。320、390 同为 72px，1280 桌面仍为 74px。标题 15px，摘要 13px，更多 44×44px。项目展开 132 个子项。长标题 01a2a5bd-4b95-7d03-b09e-542de45b2f03 在 320、390、1280 下列表文字宽 107、177、147，对话文字宽 191、256、256px。文件、目标、活动切换后核对滚轮上翻位置。独立复核以任务前快照为准，检查群聊分支、目标无写入、详情外点关闭及文件返回逻辑。
- **用户体验评价：** 2026-12-25，用户批准方案并要求一起上线查看，未收到新版使用评价。
- 2026-12-25 上线复验。前端作业 74220694-6f76-4fd0-9fe8-75d5625b8ee6，feishu-my2yul39 → feishu-my2zc8m7，服务 ready，后端保持运行。线上 Chrome 320、384、390 宽复核 72px，384×789 起点 140、212、284、356、428、500、572、644。320、390、1280 下原测试对话 01a2ac9b-db85-71b2-8670-cec0f09bf3d8 文件均为 2 条，刷新重开保留目标显隐。员工主对话及活动深链接、运行与空闲、减少动态效果均已实测。

#### 2026-12-25 · CHAT-HEADER-20261225-01 第二版
- 用户原话“快点做一版出来看看上线吧”。以已选 35fb 顶部与 side835 全高侧栏替代首版四入口布局。唯一例外为移除独占行的显隐开关，改在活动 → 当前对话 → 新建目标同行显示小眼睛。保留手机列表 72px 和群聊独有入口。
- 普通、员工对话共用单折角返回、36px 圆角方头像、点开完整标题、来源和同排 12px 消息及文件计数，选中浅内凹。原 PanelRight 带运行点，手机侧栏全高。更多菜单移到侧栏页签同行，分享、重命名、日程及会话信息仍走原操作。
- 前端及涉及文件（ui-feishu）。src/style.css，shared/features 下 conversations/components/{ChatHeader,ChatWorkspace,ConversationDetails}.tsx、project-directory/components/ConversationOrigin.tsx、status-panel/{StatusPanel.tsx,panel.css,focus/FocusActivity.tsx,focus/FocusControl.tsx}。纯展示变更。MCP conversation_details、focus_get 与原会话数据共用，眼睛只写当前浏览器的对话显隐偏好。
- 助手核验（2026-12-25）。以 feishu-my2zc8m7 清单隔离重建。普通和员工对话 320、384、390、1280 宽深浅各一次，点击全名、右栏、当前对话、眼睛、隐藏后刷新恢复、日程、会话信息、更多重命名取消、文件返回。手机高 789px，侧栏 y=0 到 789，宽 290/354/354px。320 下来源完整换行，标题区仍高 66px。用户体验评价（2026-12-25）批准试用，待看正式版。
- 2026-12-25 正式发布。作业 aaf2611f-cce2-4d10-9bb6-8355687f6a5c，feishu-my2zc8m7 → feishu-my30zcat。本人按独立差异清单自查，另单 792f5301-b3e5-4260-9c09-84bb678bdd87 的审核不计入本单。线上清单逐文件核对只变更上述 9 项，排除 e88c5a5e-fcb1-4257-a709-a90bfd55b014 的 14 项差异，工作树两项共用文件已合并并通过类型检查。
- 线上 Chrome 两类对话、四宽、深浅 16 组通过，手机侧栏从 0 到 789px。实点返回、分享弹窗、取消重命名，切文件后滚动位置 577/385/385/299px 不变。MCP 读回 01a2a5bd-4b95-7d03-b09e-542de45b2f03、01a15f37-594f-75b2-ab99-2bf055da5c80、01a2ac9b-db85-71b2-8670-cec0f09bf3d8 的版本 32/0/6 和目标数组均不变。截图 /tmp/negus-my30zcat-{shown,eye,eye-off,hidden}.png。
- 2026-12-25 纠正上一条“排除 14 项差异”的结论。独审 23d766f9-5637-449f-beea-4138c8b16821 在 my30zcat 的 ChatWorkspace.tsx（df7589ca）发现状态参数与项目路径提取偏离上版。本次按用户“复用原conversationStatus传参和项目路径处理，仅移除展示前缀”恢复，保留已验 16 组和仅手机全高的范围。候选 /tmp/fix3663 对比 my30zcat 的 308 个前端文件仅 ChatWorkspace.tsx 变化，另一共用文件 StatusPanel.tsx 无状态差异。普通、员工和运行中标题实点均高 66px。
- 群聊补验。通用 MCP room_messages 读回 chat-310f3a8b-2241-479c-8443-8a146b9ae4f6，前后名称、末条编号一致，员工 2、成员 0、消息 9。384 和 1280 原网页标题栏实点分享关闭、重命名取消、群聊详情开合，未对外发送或提交改名。
- 2026-12-25 原独审 23d766f9-5637-449f-beea-4138c8b16821 续审通过。任务追加参数被拒，改在原风控质量线程按提交 muse-4a2dfe6d-74a7-40ce-8357-2bca89dfce3e 读回通过结论。作业 06fdc507-d3a2-4eb5-9fa7-6f2ff0fb50bb 在安装目录持服务锁调用 runFrontendRelease 受控重建独立快照，feishu-my30zcat → feishu-my32w965。唯一改动 ChatWorkspace.tsx SHA256 ad86bb9413de7395cac5c1c85cccaa00e5f1e728011c278f3dee6a18b4be7012，StatusPanel.tsx c5947500 保持不变，14 项工作树文件原位保留。MCP ready，后端未重启。线上普通、员工和运行中标题栏均 66px，群聊两宽三入口及末条消息复核通过。证据 /tmp/fix3663/{publish.log,online.log,group-readback.json}。复盘 UI-HEADER-20261225-03。

### 2026-12-27 · CHAT-HEADER-20261225-01 第三版
- 用户原话（2026-12-27）“本次明确替代此前“融入顶部栏”的位置要求。消息和文件移回标题栏下方独立紧凑一行，保留小字号、按下选中态、计数、右上侧栏图标和目标显隐，不恢复下划线。来源标签直接复用列表 ConversationOrigin/SmallTag 与同一份样式，保留项目、运行状态且不挤压。”
- 只替代 2026-12-25 第二版的页签位置。普通、员工和后台对话标题下独立一行，右侧栏入口保留，活动 → 当前对话 → 目标显隐不变。群聊沿用独立入口。
- 代码及助手核验（2026-12-27）ChatHeader、ChatWorkspace、ConversationOrigin、morandi.css 和 src/style.css。前端作业 55d13c76-6b33-49c9-8b0b-48300f41bb65，feishu-my5elnra → feishu-my5exzp6。320、390、1280 深浅主题实点页签、文件 1、右栏、目标显隐及恢复、群聊分享关闭、重命名取消、详情开关。标题和页签总高 80–81px。旧普通派工来源修正另见 FEAT-002 ORIGIN-20261227-01，尚待后端切换。证据 work/motion27/liveheader.log。
- 用户体验评价（2026-12-27）明确要求独立一行，待上线体验反馈。

### 2026-12-27 · UI-SHARED-20261227-01 普通、员工和群聊共用页面
- 2026-12-27 追加验收。FeishuApp 优先按显式员工编号取目录，ChatHeader 在冷启动名称未返回时保留行高，目录失败后显示员工编号。GroupWorkspace 使用群快照项目名与人数，群详情同源。候选 feishu-my5mlorj 在 320、390、1280 宽普通、带员工参数测试线程及群聊核对文件入口、详情开合、冷暖重开。MCP 三条消息编号和内容均匹配。390 宽额外延迟和阻断目录请求，顶部高 81px，正文可读。证据 work/header27/reload2.log、delayed2.log。未发布。


- 用户原话 “一套代码方案共用，方案升级处处升级！”“有条件分支是可以的，毕竟每个页面都可能有一些特定功能，但是最基础的，除了特定功能以外的基础页面不应该有任何不同你知道吗？就像买房子，一个户型可以装修不同，但是户型都是同一个户型，最基本的承重墙哪些结构都要一模一样！然后才是每个房子自己来选择隐藏或者增加新内容！”“多余的布局代码直接删掉”。
- 同日追加原话 “你现在的消息和文件，也不是我们最开始的样子啊，你再调整一下”。本条替代第三版的纯文字紧邻展示。沿用标题下独立一行、轻内凹选中、无下划线、右侧详情及目标显隐。按 b6d3a86 恢复消息与文件的 14px 线性图标、独立计数角标、左侧缩进和间距，保留 12px 小字。手机左距 56px、间隔 20px，桌面左距 66px、间隔 16px。无文件不显示角标。群聊原有文件页签保持禁用，附件仍在消息内。
- 用户体验评价（2026-12-27）原实现的群聊仍是另一套页面，普通对话的纯文字页签也偏离原版。此次仅要求重构与验收，不发布。
- 实现（ui-feishu）src/FeishuApp.tsx 和 style.css、shared/features 下 conversations/components 的 ChatWorkspace 与 group-chat/components 的 GroupWorkspace 提供数据和特有功能。ChatFrame 持有工作区、标题、重命名、正文、输入、侧栏和转发位置。ChatHeader 只渲染一套返回、标题、状态、详情和页签。ConversationView 与 MessageTimeline 共享 MessageViewport、MessageRow、Message。ConversationComposer 与 GroupComposer 使用 ComposerFrame。ConversationDetails、StatusPanel 和群资料复用 DetailsDrawer、ProfileCard、DetailStats、WorkspaceActions。删除旧页签、独立群框架、MessageTimeline.module.css、重复详情结构和闲置更新提示定位。共用组件统一处理布局，保留各自回调、历史定位和协议。
- 助手检查评价（2026-12-27）开发前发布范围与 feishu-my5f6995 无前端差异。备份 work/shared27/base.tar。TypeScript 和 Vite 构建通过，候选 feishu-my5fx6bf。Chromium 仅替换本地候选静态资源与版本清单，连接真实服务，浏览器内分别指定深浅主题。320、390、1280 各两种主题下普通、员工入口、群聊和长标题共 24 组通过。三类同宽标题栏高度分别 81、81、80px，正文左边距 12、12、24px，输入宽 298、368、730px，侧栏宽 290、354、354px。目标和模型工具占用的空间随功能变化。实点页签、计数 0/1/2、长标题全文、附件选择取消、引用、多选、详情、目标显隐、队列、群分享关闭、改名取消、编辑回填取消、@ 草稿和技能菜单。测试群无员工，未发消息或触发唤醒。
- 真实 MCP message_list 读普通 01a2b5ea-39a0-7942-948d-b54647306dbd、员工项目 01a2b5ea-3b20-7ee0-95ad-a358100d8d9a（standard 测试线程，网页带 agent=negus-assistant 验员工控件，不操作员工主会话），room_messages 读 chat-963bb802-e9bb-4117-b940-ad620a9cb4df。三条最新消息编号和正文与网页一致，验收后复读无变化。长标题 01a2ac9b-db85-71b2-8670-cec0f09bf3d8。实测记录 work/shared27/checked.log，截图 work/shared27/shots/{320,390,1280}-{light,dark}-{compare,tabs,details}.png。对照顺序为普通、员工、群聊，页签图为原页、展开、文件。线上仍为 feishu-my5f6995。

### 2026-12-27 · 现有主题可读性和对话卡片

- 用户反馈、替代关系、涉及文件和本地验收见[深浅主题](深浅主题.md)。保留三类对话共用布局，列表每条独立成卡，原行距不变。未发布。

- 2026-12-27 feishu-my5jd2vk 公网复验普通、员工测试入口及群聊均显示消息和文件两个图标，普通对话实点切换文件再返回。
