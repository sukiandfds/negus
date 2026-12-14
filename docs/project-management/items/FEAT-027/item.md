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
