---
id: FEAT-015
type: feature
title: 自然语言生图与自动化工作台
category: development
priority: P2
status: in_progress
updated_at: 2026-11-11
source: docs/negus-knowledge/features/feature-records/FEAT-015-image-generation-and-automation-workbench.md
related: [FEAT-001, FEAT-002, FEAT-003, FEAT-007, FEAT-008]
owner: product_and_runtime
product_base_commit: c8c7b66d686fb3a896c4c939fe6dec9bb2d8d8d4
product_commit: f1ac977e4db3b797e636219f1958d704f19a10c8
docs_commit: f1ac977e4db3b797e636219f1958d704f19a10c8
audited_product_commit: pending
sync_status: uncommitted
next_action: 经用户授权发布正式设置页和图片配置服务，再做浏览器及供应商验收
last_user_visible_change: 网页生图已进入真实 Codex Thread/Turn；2.35：1 4K、同会话自动引用上一张图编辑及普通后续对话均已真实通过
---

# 自然语言生图与自动化工作台

## 用户原话

以下内容按对话出现顺序原样保留：

> 我需要加入生图功能。但是我没想好怎么加。我有一个能正常生图的中转站和对应的api，已经实测可用。根据我们目前的架构，你觉得怎么样比较好？

> 目前整个系统接入的都是codex gpt5.6模型，以luna 5.6为主。我期待的是，我用自然语言就能触发生图。同时，以后还可能引入其他skills、harness类似机制，以及open claw等机制，以及定时任务。

> 这和codex、gpt、gemini、claude等工具的方式和逻辑是一样的吗？做个快速调研。

> 同时，之后可能会有专门生图的自动化工作台。而不只是一个简单的skills。请你知悉。给一个初步方案。列为正式需求，记录在我们的项目管理和项目进度中。就是那个能写下我原话的那个系统。调研报告也总结好。

> 目前也是用中转站在用codex，你给的这个方案能在codex中用吗？而不是我们的单人网页版codex？

> 怎么处理比较好？又高效又通用又便于维护？

> 会不会太复杂了。还能精简吗？会损失什么？难度排序呢？

> 也就是先在原生codex跑通是吗？能直接迁移到我们的网页codex吗？

> 那请你开始。可以适当参考之前的别的项目的成果。

> 我期待的是，相关功能有对应文件拆分管理，目前已有文件只负责调用，避免造成一个文件巨大不好维护。其实用关键词也可以吧？

> 能成功生成，但是一直请求，导致中转平台一直显示尚未生成

> 怎么修？反正我看结果是对的。那当然最好是等待结果。平台文档在：https://api.happyevering.xyz/docs/

> 感觉做第一个识别小数比例和全角冒号 2.35：1 就好了其他的是不是没必要？你觉得有必要吗？还有个问题。单次生成后，无法继续在该对话框中和助手对话沟通，无法发送消息，也无法根据之前的内容去修改第一张图片

> 我以为是把我们的原话发给中转站进行生成。

> 官方codex内置的image_generation 工具调用，怎么 处理这些字段请求的？我以为我们有gpt5.6起码能分析我们的prompt再填写？prompt：一张2.35：1电影画幅……4K，极度真实 model：gpt-image-2-4k size：1:1 n：1

> 请你自主高效进行修改、修复、验证。你有充足的时间，但是不能钻牛角尖。我明天早上起来进行验收。确保给我一个完美的图片生成系统。

> 现在我先请你帮我在左边列表，已有内容下面，做一个样式改动：加一条横线进行区隔，并且上面的功能列表，作为默认功能。但是先不用分组展开和折叠。然后横线下方，帮我加一个新的小页面，名称叫做“增加边框”。里面具体的功能大概就是，我可以上传图片，然后上传之后有图片样式预览、分辨率识别等显示信息，然后点击开始处理，就能出现一个处理好的图片供我下载。具体的处理方式我稍后和你慢慢沟通。因此具体的处理方式先不做。

## 助手初步理解

用户需要的不只是一次性的生图 Skill，而是一项可从自然语言对话触发、以后也能被专门工作台、定时任务和其他 Agent 运行时复用的正式系统能力。当前仍由 Codex GPT-5.6，主要是 Luna 5.6，负责理解自然语言；实际图片生成由已经验证可用的中转站 API 完成。

## 简短摘要

先建立自然语言生图能力，再在同一执行底座上扩展批量、模板化、定时和可视化管理的自动化工作台。

## 具体内容

- 对话入口：用户直接说“画一张……”“根据这张图修改……”即可触发，不要求记忆固定命令。
- 执行底座：生图是正式 Capability，不把调用逻辑写死在前端或单个 Skill 中。
- 结果管理：生成结果进入现有媒体与交付物体系，支持预览、下载、版本和后续修改。
- 自动化工作台：以后可管理提示词模板、参考图、尺寸、批量任务、队列、历史、失败重试、成本和定时规则。
- 扩展入口：Codex Skill、MCP、OpenClaw、Harness 类流程、定时任务和未来其他模型都调用同一个能力执行层。

## 预计效果

用户在普通对话中自然描述图片需求后，可以看到真实生成状态和图片结果；需要批量生产或重复流程时，可以进入专门工作台配置模板、参考素材、数量、计划和运行记录。无论从对话、工作台还是定时任务发起，生成结果和状态都在同一条可追溯链中，不会形成多套互不兼容的生图逻辑。

## 关联条目

- `FEAT-001`：单人 Codex 对话与执行事件。
- `FEAT-002`：群聊和多 Agent 入口。
- `FEAT-003`：图片与附件展示。
- `FEAT-007`：交付物、版本和审核。
- `FEAT-008`：其他生成型工作流的独立服务边界参考。

## 当前状态

对话生图核心已完成：自然语言请求进入真实 Codex Thread/Turn，并通过已配置的 `negus_image` 工具生成或编辑图片；同一 Thread 的连续改图、结果去重和普通后续对话已有实现。侧栏“增加边框”页面也已实现上传、2:3 居中裁剪、白边和旋转处理。尚未实现的是完整通用 `CapabilityRun`、Artifact 登记、批量模板、生图工作台和定时任务；这些后续范围的优先级尚未确认。

## 当前证据

- `docs/negus-knowledge/features/feature-records/FEAT-015-image-generation-and-automation-workbench.md`
- `docs/negus-knowledge/research/IMAGE_GENERATION_CAPABILITY_AND_AUTOMATION_WORKBENCH_RESEARCH_2026-08-04.md`
- `.codex/config.toml`
- `windows/server/image-generation/happyevering-client.mjs`
- `windows/server/image-generation/image-contract.mjs`
- `windows/server/image-generation/image-output.mjs`
- `windows/server/image-generation/mcp-server.mjs`
- `windows/server/image-generation/image-generation-run-store.mjs`
- `windows/server/routes/conversation-routes.mjs`
- `windows/server/codex-thread-history.mjs`
- `windows/tests/image-contract.test.mjs`
- `windows/tests/image-generation-mcp.test.mjs`
- HappyEvering 官方文档：`https://api.happyevering.xyz/docs/`
- 产品基线：`267a27cd9c6c8ab141dcc1e743d38d38a9d7f611`

## 2026-11-11 后续范围

对话生图和“增加边框”已经可用；批量模板、生图工作台、Artifact 登记和定时任务仍是后续需求。它们的具体优先顺序尚未确认，不应在用户选择范围前直接开发全部能力。

2026-11-26 用户澄清：「我们的自制插件，放在‘应用中心下面’。自制插件的样式就等同于应用中心的层级样式，然后再下级才是我们的增加边框。」侧栏按此层级展示，替代早先横线分隔和小标题的摆放。

2026-12-01 用户对 Lynn 仿拍工作台要求：「1.改用新版模型。2.修复严重错误。3.小修小改先忽略」。工作台由固定 2.5 Flare 改为从当前供应商模型目录选择最新候选；保持同一任务号恢复断网请求，按实际附件顺序指定场景和构图。

2026-12-03 用户反馈：「图片消息发送了 2 次」，核查后要求「快改好」。生图或改图成功由工具自动展示结果一次，助手最终仅用文字确认，不再贴图或重复链接。

2026-12-06 用户明确对话图片工具：「正常的生图流程不需要查模型，报错显示模型不可用不存在才去查询。」生图、改图直接使用当前模型；供应商明确报告模型不存在或不可用时才查询并展示候选，其他错误原样返回。此条针对对话图片工具。

### 2026-12-13 精简版自制插件（本次对话）

用户原话：“negus-plugins/  我觉得放到 negus-core/    文件夹里”，“插件显示的位置先保持不变吧”，“不可以出现需要用户要手动配置之类的步骤”，“但是我们可以提前分好类。”
精简版独立管理插件，替代主体内写死白边入口的方式。加载分启动、空闲和按需三类，白边空闲预加载。按 negus-core/negus-plugins/README.md 开发，受控重启发现目录并注册网页和 MCP。

2026-12-13 本次对话用户原话：“那就都对齐网页端啊？” 精简版增加边框以插件栏原有 Canvas 渲染为准。网页和 MCP 共用插件 shared/border.mjs 的 renderBorderedImage，替代助手端 Sharp 处理。网页本地下载，助手使用本机浏览器并保存项目文件。

2026-12-13 用户原话：“给网页加一个「保存到项目」，没有必要。”“mcp保留和用户同样的能力，插件也提供本地给mcp调用的接口。”“在正常对话中发给助手，助手收到图不就能处理了？” 本次先做同机：用户在普通对话发图后，助手直接复用该附件，以 MCP 调用网页共用白边函数，在原对话展示一个可预览、下载的成品。这替代上条在普通对话中必须经浏览器、把成品存入项目的约定。独立的项目 MCP 操作保留；网页仍本地处理和下载。多主机时再考虑沿用普通用户的联网入口。开发注意事项更新到插件 README。

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** 读取图片模型目录与配置成功；未发起生成/改图审批。
- **后续代码审核：** M8 供应商地址与默认模型配置、M11 客户端公共解析已通过代码审核，生产原入口待复验。
- **涉及文件：** windows/server/image-generation/{configured-image-client,happyevering-client,fast-image-client,image-contract,image-settings,image-output,routes,lynn-workbench-routes}.mjs；windows/server/external-assistant/{tools,output-tools}.mjs；ui-feishu/shared/features/image-generation/ImageSettings.tsx。
- **共用与差异：** MCP image_generate/edit_image 与网页经同一配置/路由进入图片服务。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)
