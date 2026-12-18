# FEAT-015 更新记录

### 2026-12-19：统一 Negus Image、仿拍服装分组和旧服务清理

- 状态：开发完成，未发布、未重启生产服务，等待用户确认发布。
- 统一基础能力：新增 `image-service.mjs` 和 `image-run-store.mjs`；供应商适配器只负责协议。对话、项目图片、网页仿拍、`photo_job` 和 `negus-image` 技能统一使用设置中的模型、默认质量、参数归一化、保存、幂等键、运行记录及结构化错误。只有明确传入 `model_policy: "latest"` 时才查询目录模型，默认使用已保存模型。
- 仿拍服装人设图：网页和 MCP 共用 `task-service.mjs`。用户可指定已有服装人设图；未指定时按项目、人物图和服装分组复用首次生成的 Anchor。新分组才生成新 Anchor，任务记录 `decision`、`groupKey`、`evidence`、输入摘要、来源、`anchorId` 和 `runId`。成片固定按人物身份图、服装人设图、原片三张参考图组装提示词。
- 回执与质量：设置页和图片配置 MCP 增加默认质量；未指定时保持原有自动规则，指定时按请求值执行。网页仿拍和 `photo_job_list/get` 回执均包含比例、分辨率、模型、质量。
- 共享任务：网页直接创建的任务保存到共同任务存储，`photo_job_list/get` 按项目权限读取同一记录；新增 `photo_outfit_list` 供 MCP 选择已有服装人设图。项目的图片生成仍保留本人审批。
- 清理：Lynn 删除 `server/index.mjs`、`server:legacy`、旧独立配置和供应商调用、旧服装 Anchor 入口、无引用组件/客户端/样式/预览文件及任意路径读取接口。保留新版手机页面、共享提示词、历史任务与项目文件。
- 定向验证：Negus 相关 39 项测试通过；仿拍仓库 7 项测试通过；仿拍 TypeScript + Vite 构建通过；Negus 前端 TypeScript + Vite 构建通过。
- 原入口验收：隔离 Negus 实例中通过原网页接口完成上传、三图仿拍、服装人设图生成、刷新恢复，并用 MCP 读取同一任务及四项回执；对话 `edit_image`、项目图片执行和本机技能同一服务调用均完成模拟供应商联调。真实 Chrome 在 320、390、768、1440 宽度通过，刷新不重复提交，未授权访问仍为 401，无页面错误。
- 真实供应商验收：隔离目录读取现有默认配置，在 1K、3:4、显式 `quality: low` 下执行服装人设图和最终成片各一次。任务 `9d87fa5e-608c-4980-b6ea-3e74a68e6f6b` 完成，服装人设图 `runId=ebbdaba5-890b-4346-8642-9c0bab3bdcab`，成片 `runId=71bef393-fb52-45c5-b5de-2c2f9220b26b`；网页回执为 `gpt-image-2.5-sunburst`，MCP `photo_job_list/get` 读到同一任务、成片和服装人设图。测试输出与运行记录均写临时目录并在验收后清理。

### 2026-11-11 开发需求表状态校正

- 状态：in_progress
- 本次更新：补记侧栏“增加边框”工具已经实现；将对话生图核心、连续改图与仍待开发的 Artifact、批量模板、工作台和定时任务分开描述。
- 用户影响：需求表准确区分现在可直接使用的图片能力与后续自动化范围。
- 证据：`ui-feishu/src/components/BorderToolPage.tsx`、`docs/project-management/INDEX.md`。

### 2026-11-08：左侧增加“增加边框”页面骨架

- 用户要求在左侧默认功能之后增加分隔线和“增加边框”入口；首版仅提供图片本地上传、预览、文件名、分辨率、比例和大小信息，并预留处理结果与下载区域。
- 当前不实现图片处理、不把图片上传到服务器；“开始处理”明确提示处理方式尚未接入，不生成伪造结果图。
- TypeScript 与 Vite 生产构建通过，共转换 2132 个模块；`git diff --check` 通过。Negus 后台审核通过后已发布前端 `feishu-mw7y2oem`，运行接口确认该版本；本次仅前端变更，未重启后端。

### 2026-09-30：对话生图接入修复

- 统一启动器注册图片工具，普通与员工/群聊共享调用说明，完善 Sunburst 尺寸与质量。真实跨目录工具发现通过，媒体展示沿用原链路。
- 待发布；不重复执行付费生图。验证边界见功能档案。

### 2026-09-30

- 新增正式设置页、图片配置保存/查询/测试及 MCP 动态读取；模型设置仅前端。
- 20 项定向测试、TypeScript、独立构建通过；未发布、未重启、未调用付费生图。浏览器认证不可用，状态 handoff_pending。
- 细节与边界见 FEAT-015 v0.6.0，不改变原聊天配置。

### 2026-08-05 01:04 +08:00

- 状态：in_progress
- 用户可见变化：网页中的生图请求与普通消息一样进入真实 Codex Thread/Turn；发送原话立即跨设备显示，GPT-5.6 理解完整上下文后调用图片工具，完成后可继续聊天或要求修改上一张图。
- 参数修复：支持小数比例和全角冒号；`2.35：1 + 4K` 归一化为 `gpt-image-2-4k + 3840x1632 + n=1`，不再静默回退方图。
- Provider 修复：不再发送 `async: true`，默认等待 HappyEvering 最终结果；只有 Provider 明确返回 `202` 时才按同一个任务 ID 轮询，不会重新提交生成订单。
- 会话修复：删除网页关键词识别和独立执行旁路；图片工具结果使用真实 `mcpToolCall` Item、稳定 ID 和 Media URL，同一 Turn 内与最终回答去重。
- 连续改图：真实 GPT-5.6 Thread 已把首图路径自动传给 `edit_image`，完成背景修改后又继续普通对话，未锁输入、未误调用工具。
- 真实验收：首图实际为 `3840x1632`；生成和编辑各发生一次 MCP 调用，两张图片均可读取并通过视觉检查；测试 Thread 已归档。
- 旧会话迁移：旧版假生图会话首次续聊时自动创建真实 Thread，把最近生成图作为参考附件带入当前消息并切换页面；旧记录仍可读取，但不再占用活动会话列表。
- 自动验证：app-server MCP 探针通过，全部 Node 测试 103 项通过，生产 UI 构建通过，`git diff --check` 通过。
- 重启验证：`9360` 已安全切换到新进程；健康接口、模型接口和真实归档 Thread 读取正常，两张图片各保留一个唯一图片块，两个 Media URL 均返回 `200 image/png`。
- 保留边界：旧 `runtime/image-generation-runs.json` 仅用于历史记录兼容；Artifact、完整运行底座、批量工作台和定时任务仍属后续范围。

### 2026-08-04 18:39 +08:00

- 状态：in_progress
- 本次更新：完成网页单人 Codex 最小生图闭环。明确关键词触发后，请求立即返回，后台直接复用 HappyEvering Provider，并通过现有执行状态、会话消息和 Media 显示结果。
- 文件边界：关键词识别、参数解析、网页执行服务、Provider、图片保存和运行记录分别管理；现有对话路由只负责调用和分流。
- 持久化：图片保存到项目 `runtime/generated-images/<runId>`，运行记录保存到 `runtime/image-generation-runs.json`；全新空会话只生图时，服务重启后仍出现在侧栏并可查看图片。
- 真实验收：网页版生成一张 1:1、1K 产品摄影图成功，状态显示、缩略图、大图查看和重启恢复均通过。
- 自动验证：全部 Node 测试 94 项通过，生产 UI 构建通过。
- 剩余范围：Artifact、完整通用运行底座、专门生图工作台和定时任务继续作为后续阶段。

### 2026-08-04 17:16 +08:00

- 状态：in_progress
- 本次更新：将项目级生图 MCP 从 `lynn_image` 正式命名为 `negus_image`，用户可见名称为 Negus Image。
- 兼容性：MCP 自报名称、错误前缀、Skill 引用和测试断言已同步；底层 `LYNN_IMAGE_*` 环境变量继续兼容，无需重新配置。
- 验证基线：此前已通过同一 MCP 执行一次 16:9、2K（2560×1440）真实生图；本次改名后继续运行 Mock/STDIO 测试确认功能不变。
- 用户影响：后续在 Codex 中看到和调用的 MCP 标识为 `negus_image`；网页版尚未接入。

### 2026-08-04 16:17 +08:00

- 状态：in_progress
- 本次更新：完成原生 Codex 最小生图闭环代码。项目级 `.codex/config.toml` 注册 `lynn_image` STDIO MCP，提供 `generate_image` 和 `edit_image`；Provider 负责 HappyEvering JSON/multipart 请求、异步轮询、`Retry-After`、Base64/URL 结果和本地保存。
- Skill：`C:\Users\LIUHANCONG\.codex\skills\lynn-image-generate` 已改为调用 MCP，不再以旧 PowerShell 脚本作为正常入口；`quick_validate.py` 校验通过。
- 密钥：旧 Skill 中的 API Key 已迁移到 Windows 用户环境变量，仓库与新版 Skill 配置不保存密钥明文；新开的 Codex 任务才能继承新环境变量和项目 MCP 配置。
- 验证：`node --check` 通过；`node --test windows/tests/image-generation-mcp.test.mjs` 5/5 通过，覆盖异步轮询、多参考图与 Mask、URL 下载与真实扩展名、错误脱敏、STDIO MCP 工具发现。
- 用户影响：当前项目的新 Codex 任务可以发现自然语言生图/改图工具；现有网页 Codex 与 UI 未改变。
- 未执行：没有启动或重启现有项目服务，没有运行浏览器检查，没有调用真实付费生图接口，没有提交或推送。
- 下一步：新开项目 Codex 任务确认 MCP 自动发现；用户明确授权后用 `gpt-image-2`、1K、1:1、单张图片做最低成本真实验收，再接网页 Codex 薄适配层。

### 2026-08-04 15:18 +08:00

- 状态：planned
- 本次更新：核查 HappyEvering 官方图片 API 文档，点检昨天建立的临时 `lynn-image-generate` Skill，并把平台合同、实现冲突、未确认边界和正式改造方案写入调研报告与功能方案。
- 已确认：平台支持生成、编辑、多参考图、PNG Mask、1K/2K/4K、URL/Base64、SSE 和异步任务；异步轮询必须使用原接口、原模型和 `Retry-After`，成功结果只能领取一次。
- Skill 结论：可继续作为协议验证工具，但不能作为产品运行底座；正式调用应迁入 `ImageCapability + CapabilityRun + HappyEveringImageProvider + Media/Artifact`。
- 关键约束：平台未公开取消和幂等接口，提交未知时不能盲目重试；项目 SSE 与 Provider SSE 必须分层。
- 下一步：定义 M1 Schema 和 Provider Adapter，建立不调用付费接口的 Mock 合同测试，再确定 Dynamic Tool 或 MCP 接入。
- 未执行：没有修改产品代码，没有调用生图 API，没有增加 UI，没有启动服务或测试。

### 2026-08-04 14:39 +08:00

- 状态：planned
- 本次更新：将自然语言生图和未来专门的生图自动化工作台列为正式需求；保存用户原话，完成 Codex/GPT、Gemini、Claude 的 Skills、工具调用和生图机制快速调研。
- 用户影响：当前产品行为没有变化；需求已进入项目管理和项目进度，后续开发可以沿同一编号追踪。
- 当前方案：Luna 5.6 负责自然语言理解，项目建立模型无关的 Capability 执行层；对话、工作台、定时任务和外部 Agent Runtime 复用同一个生图能力。
- 未执行：没有修改产品代码，没有调用生图 API，没有增加 UI，没有启动服务或测试。
- 证据：`docs/negus-knowledge/features/feature-records/FEAT-015-image-generation-and-automation-workbench.md`；`docs/negus-knowledge/research/IMAGE_GENERATION_CAPABILITY_AND_AUTOMATION_WORKBENCH_RESEARCH_2026-08-04.md`。

- 2026-12-13 精简版 feishu-mxlwq4e6 上线。MCP image_border 生成 1040×1581 PNG，file_read 读回 34638 字节。网页保留本机画布，助手使用 Sharp。

- 2026-12-13 白边助手改为调用网页 Canvas 渲染。用户要求“也不用验了改好就是了”，仅改源码。旧版 MCP 验收对应 Sharp 路径。

## 2026-12-14 20:15 +08:00 · 质量审查（MCP 实测）

- 状态：in_progress
- 本次更新：2026-12-14 MCP 实测 list_image_models 返回 5 个模型（默认 gpt-image-2.5-flare）、image_config_list 返回 1 套配置（密钥已隐藏）；生成/改图需本人批准未触发。发现图片供应商 URL 与默认模型在多个文件重复硬编码。
- 用户影响：图片模型目录与配置可读；生成需审批；硬编码导致更换供应商/默认模型需改多处。
- 证据：work/quality-review-20261214/report.md
