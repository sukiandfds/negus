# 模型与配置（CFG）

由 validate.mjs 生成，请修改 [领域目录](../catalog/CFG.json)。

| 编号 | 操作 | 别名 | 网页入口 | MCP |
| --- | --- | --- | --- | --- |
| [CAP-CFG-001](#cap-cfg-001) | 查看模型目录、默认值和榜单 |  | 对话输入框 → 模型设置 / 展开模型设置 → 模型<br>模型设置 → 编辑配置 / 配置列表 → 默认配置标记<br>模型设置 / 模型旁的查看智力效率 → 刷新智力效率 | model\_catalog · model\_list<br>model\_catalog · model\_defaults\_get<br>model\_catalog · model\_benchmark\_list |
| [CAP-CFG-002](#cap-cfg-002) | 设置 Negus 默认模型和思考强度 |  | 模型设置 → 编辑配置 / 配置操作 → 设为默认 → 保存 | cfg\_channel · model\_defaults\_set |
| [CAP-CFG-003](#cap-cfg-003) | 查看渠道、倍率和公开价格 |  | 对话输入框 → 模型设置 / 配置下拉框<br>模型设置 → 编辑配置 / 配置列表 → 分组倍率 | model\_catalog · channel\_list |
| [CAP-CFG-004](#cap-cfg-004) | 刷新全部配置或探测当前渠道目录 |  | 模型设置 → 编辑配置 / 刷新配置<br>对话输入框 → 模型设置 / 刷新配置模型 | cfg\_channel · channel\_catalog\_refresh<br>cfg\_channel · channel\_probe |
| [CAP-CFG-005](#cap-cfg-005) | 查询渠道模型与推理档位 |  | 模型设置 → 编辑配置 / 编辑 → 查询模型 → 查询结果 | cfg\_channel · channel\_discover |
| [CAP-CFG-006](#cap-cfg-006) | 测试渠道模型回复 |  | 模型设置 → 编辑配置 / 测试配置 → 测试模型 → 测试 | cfg\_channel · channel\_test |
| [CAP-CFG-007](#cap-cfg-007) | 修改渠道名称、默认模型和思考等级 |  | 模型设置 → 编辑配置 / 操作 → 编辑 → 名称、默认模型、默认思考等级 → 保存 | cfg\_channel · channel\_label\_set<br>cfg\_channel · channel\_model\_set |
| [CAP-CFG-008](#cap-cfg-008) | 删除单个渠道或申请删除 |  | 模型设置 → 编辑配置 / 操作 → 删除 → 确认 | approval\_config · channel\_delete\_request<br>approval · owner\_action\_request<br>approval · approval\_list |
| [CAP-CFG-009](#cap-cfg-009) | 确认清理刷新后为空的渠道 |  | 刷新配置结果 / 空目录提示 → 确认删除 | approval\_config · channel\_cleanup\_request<br>approval · approval\_request<br>approval · owner\_action\_request<br>approval · approval\_list |
| [CAP-CFG-010](#cap-cfg-010) | 查看图片供应商配置和模型价格 |  | 设置 → 图片生成 / 刷新配置 → 选择图片配置 | cfg\_image · image\_config\_list<br>model\_catalog · list\_image\_models |
| [CAP-CFG-011](#cap-cfg-011) | 切换默认图片供应商 |  | 设置 → 图片生成 / 选择图片配置 → 设为默认配置 | cfg\_image · image\_config\_select |
| [CAP-CFG-012](#cap-cfg-012) | 添加、复制或编辑图片配置 |  | 设置 → 图片生成 / 添加配置、复制配置或编辑 → 保存配置<br>设置 → 图片生成 / 用户 Key、分组 Key | cfg\_image · image\_config\_update<br>approval · owner\_action\_request |
| [CAP-CFG-013](#cap-cfg-013) | 查询图片分组模型或测试生图 |  | 设置 → 图片生成 / 分组模型 → 查询模型、测试生图 | cfg\_image · image\_config\_probe |
| [CAP-CFG-014](#cap-cfg-014) | 删除图片配置或申请删除 |  | 设置 → 图片生成 / 删除配置 | approval\_config · image\_config\_delete\_request<br>approval · owner\_action\_request<br>approval · approval\_list |
| [CAP-CFG-015](#cap-cfg-015) | 查看和测试 Cloudflare 连接 |  | 设置 → 账号连接 / Cloudflare → 测试连接 | cfg\_connection · connection\_status<br>cfg\_connection · connection\_test<br>cfg\_cloudflare · cloudflare\_status<br>cfg\_cloudflare · cloudflare\_discover |
| [CAP-CFG-016](#cap-cfg-016) | 列出已连接的云资源 |  |  | cfg\_connection · cloud\_resource\_list<br>cfg\_cloudflare · cloudflare\_call |
| [CAP-CFG-017](#cap-cfg-017) | 连接、重新授权或断开 Cloudflare |  | 设置 → 账号连接 / Cloudflare → 连接或断开 | approval · owner\_action\_request<br>approval · approval\_list |
| [CAP-CFG-018](#cap-cfg-018) | 添加、复制渠道及管理渠道凭证 |  | 模型设置 → 编辑配置 / 添加配置、复制或编辑 → API 地址、替换或清空 → 保存 | approval · owner\_action\_request<br>approval · approval\_list |
| [CAP-CFG-019](#cap-cfg-019) | 用临时密钥检查浮生可用模型 |  | 项目状态 / 检查模型 → 查询模型 | approval · owner\_action\_request |
| [CAP-CFG-020](#cap-cfg-020) | 查看用量账号配置状态和保存账号 |  | 账户用量 / 设置账户令牌或更新账户令牌 → 保存账户令牌 | approval · owner\_action\_request |
| [CAP-CFG-021](#cap-cfg-021) | 在对话私密输入框保存凭证或取消 |  | 当前对话 / 私密输入框 → 保存或关闭 | request\_secret\_input<br>approval · owner\_action\_request |
| [CAP-CFG-022](#cap-cfg-022) | 查看与启停 Codex 原生技能 |  | 设置 → Codex 原生功能 / Codex 环境 → 功能类别 → 技能 → 刷新或切换条目开关<br>对话输入框 / 输入 / 打开命令菜单 → Skills | cfg\_codex · codex\_skill\_list<br>cfg\_codex · codex\_skill\_set |
| [CAP-CFG-023](#cap-cfg-023) | 查看与启停 Codex 原生 Beta 功能 |  | 设置 → Codex 原生功能 / Codex 环境 → 功能类别 → 实验功能 → 刷新或切换条目开关 | cfg\_codex · codex\_experiment\_list<br>cfg\_codex · codex\_experiment\_set |
| [CAP-CFG-024](#cap-cfg-024) | 申请云资源变更，由本人执行 |  | 设置 → 外部助手活动 / 等待本人审批 → 批准或驳回 | approval\_config · cloud\_change\_request |

## CAP-CFG-001

### 查看模型目录、默认值和榜单

业务操作

查看模型、支持的思考等级和已保存默认值。智力效率按版本筛选，展示同次读取的评分、时间和成本。

- 需求 [docs/project-management/items/FEAT-022/item.md](<../../../docs/project-management/items/FEAT-022/item.md>)、[docs/project-management/items/FEAT-022/item.md#menu-local](<../../../docs/project-management/items/FEAT-022/item.md#menu-local>)、[docs/project-management/items/FEAT-022/item.md#negus-default-task](<../../../docs/project-management/items/FEAT-022/item.md#negus-default-task>)
- 网页 对话输入框 → 模型设置 / 展开模型设置 → 模型 · setOpen、refreshModelCatalog · GET /api/models [ui-feishu/shared/features/models/components/ModelSettingsControl.tsx](<../../../ui-feishu/shared/features/models/components/ModelSettingsControl.tsx>)
- 网页 模型设置 → 编辑配置 / 配置列表 → 默认配置标记 · useChannelCatalog、refreshModelDefaults · GET /api/model-defaults [ui-feishu/shared/features/models/components/ChannelManager.tsx](<../../../ui-feishu/shared/features/models/components/ChannelManager.tsx>)
- 网页 模型设置 / 模型旁的查看智力效率 → 刷新智力效率 · toggle、refresh · GET https://codexradar.com/ [ui-feishu/shared/features/intelligence-efficiency/components/IntelligenceEfficiencyControl.tsx](<../../../ui-feishu/shared/features/intelligence-efficiency/components/IntelligenceEfficiencyControl.tsx>)
- MCP model\_catalog · model\_list · includeUnavailable 可选，默认过滤停用项 [windows/server/external-assistant/model-tools.mjs](<../../../windows/server/external-assistant/model-tools.mjs>)
- MCP model\_catalog · model\_defaults\_get [windows/server/external-assistant/model-tools.mjs](<../../../windows/server/external-assistant/model-tools.mjs>)
- MCP model\_catalog · model\_benchmark\_list [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 listModels · 当前对话服务的模型目录 [windows/server/conversations/conversation-service.mjs](<../../../windows/server/conversations/conversation-service.mjs>)
- 业务 listModels · 原生模型与供应商目录 [windows/server/models/model-provider-service.mjs](<../../../windows/server/models/model-provider-service.mjs>)
- 业务 read · 已保存的选择 · runtime/model-defaults.json [windows/server/models/model-defaults-store.mjs](<../../../windows/server/models/model-defaults-store.mjs>)
- 业务 backgroundTaskRoute · MCP 单列的执行回退来源 [windows/server/tasks/model-policy.mjs](<../../../windows/server/tasks/model-policy.mjs>)
- 业务 readIntelligenceEfficiency · Codex Radar 公开榜单 [ui-feishu/shared/features/intelligence-efficiency/data/intelligenceEfficiencyApi.mjs](<../../../ui-feishu/shared/features/intelligence-efficiency/data/intelligenceEfficiencyApi.mjs>)
- 相关能力 [CAP-CFG-002](CFG.md#cap-cfg-002)、[CAP-CFG-003](CFG.md#cap-cfg-003)、[CAP-CONV-007](CONV.md#cap-conv-007)
- 差异 网页默认值接口只读已保存配置，MCP 另返回 executionFallback。

## CAP-CFG-002

### 设置 Negus 默认模型和思考强度

业务操作

先暂选，保存后供新对话和未指定模型的新派工使用。切换配置时带入渠道思考等级，原配置沿用已存强度。

- 需求 [docs/project-management/items/FEAT-022/item.md#negus-default-task](<../../../docs/project-management/items/FEAT-022/item.md#negus-default-task>)、[docs/project-management/items/FEAT-022/item.md#edit-active-model](<../../../docs/project-management/items/FEAT-022/item.md#edit-active-model>)
- 网页 模型设置 → 编辑配置 / 配置操作 → 设为默认 → 保存 · setDefault、save、writeModelDefaults · POST /api/model-defaults/selection [ui-feishu/shared/features/models/components/ChannelManager.tsx](<../../../ui-feishu/shared/features/models/components/ChannelManager.tsx>)
- MCP cfg\_channel · model\_defaults\_set · modelProviderId、model、可选 effort [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 saveModelDefaults · 核对渠道与模型归属 [windows/server/models/model-channels.mjs](<../../../windows/server/models/model-channels.mjs>)
- 业务 save · 默认选择和强度 · runtime/model-defaults.json [windows/server/models/model-defaults-store.mjs](<../../../windows/server/models/model-defaults-store.mjs>)
- 相关能力 [CAP-CFG-001](CFG.md#cap-cfg-001)、[CAP-CFG-007](CFG.md#cap-cfg-007)
- 差异 MCP 可显式传 effort，网页设为默认时由配置带入。

## CAP-CFG-003

### 查看渠道、倍率和公开价格

业务操作

展开菜单只读本地配置，管理列表显示渠道倍率。渠道查询返回价格表及可用状态。

- 需求 [docs/project-management/items/FEAT-022/item.md#menu-local](<../../../docs/project-management/items/FEAT-022/item.md#menu-local>)、[docs/project-management/items/FEAT-011/item.md](<../../../docs/project-management/items/FEAT-011/item.md>)、[docs/project-management/items/FEAT-022/item.md#balance-config-disappear](<../../../docs/project-management/items/FEAT-022/item.md#balance-config-disappear>)
- 网页 对话输入框 → 模型设置 / 配置下拉框 · 展开菜单读取本地配置 · GET /api/model-channels?pricing=0 [ui-feishu/shared/features/models/components/ModelSettingsControl.tsx](<../../../ui-feishu/shared/features/models/components/ModelSettingsControl.tsx>)
- 网页 模型设置 → 编辑配置 / 配置列表 → 分组倍率 · load · GET /api/model-channels，强制刷新用 refresh=1 [ui-feishu/shared/features/models/components/ChannelManager.tsx](<../../../ui-feishu/shared/features/models/components/ChannelManager.tsx>)
- MCP model\_catalog · channel\_list · refresh 可选，返回 channels、pricing 和版本 [windows/server/external-assistant/model-tools.mjs](<../../../windows/server/external-assistant/model-tools.mjs>)
- 业务 listChannels · 共享、内置与原生渠道 [windows/server/models/model-channels.mjs](<../../../windows/server/models/model-channels.mjs>)
- 业务 readPublicRatios · 公开价格倍率 [windows/server/usage-monitor/fusheng-usage-service.mjs](<../../../windows/server/usage-monitor/fusheng-usage-service.mjs>)
- 业务 readChannelRatios · 按渠道匹配分组倍率 [windows/server/usage-monitor/fusheng-usage-service.mjs](<../../../windows/server/usage-monitor/fusheng-usage-service.mjs>)
- 相关能力 [CAP-CFG-001](CFG.md#cap-cfg-001)、[CAP-CFG-004](CFG.md#cap-cfg-004)、[CAP-CFG-007](CFG.md#cap-cfg-007)
- 差异 MCP 另合并 channelAvailability，网页列表接口未执行这一步。

## CAP-CFG-004

### 刷新全部配置或探测当前渠道目录

业务操作

按渠道刷新，分别显示失败和空目录。刷新后重新读取模型，空目录另行确认删除。

- 需求 [docs/project-management/items/FEAT-022/item.md#refresh-configurations](<../../../docs/project-management/items/FEAT-022/item.md#refresh-configurations>)
- 网页 模型设置 → 编辑配置 / 刷新配置 · refreshConfiguration · POST /api/model-channels/catalog · refresh [ui-feishu/shared/features/models/components/ChannelManager.tsx](<../../../ui-feishu/shared/features/models/components/ChannelManager.tsx>)
- 网页 对话输入框 → 模型设置 / 刷新配置模型 · refresh · POST /api/model-channels/catalog · refresh，旧入口 GET /api/models?refreshProvider=… [ui-feishu/shared/features/models/components/ModelSettingsControl.tsx](<../../../ui-feishu/shared/features/models/components/ModelSettingsControl.tsx>)
- MCP cfg\_channel · channel\_catalog\_refresh · 可选 modelProviderId，省略刷新全部 [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- MCP cfg\_channel · channel\_probe · modelProviderId，返回模型数量 [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 refreshChannelCatalog · 逐个处理目标配置并为可清理项生成票据 [windows/server/models/model-channels.mjs](<../../../windows/server/models/model-channels.mjs>)
- 业务 refreshProviderModels · 指定供应商的模型目录 [windows/server/models/model-provider-service.mjs](<../../../windows/server/models/model-provider-service.mjs>)
- 相关能力 [CAP-CFG-003](CFG.md#cap-cfg-003)、[CAP-CFG-005](CFG.md#cap-cfg-005)、[CAP-CFG-009](CFG.md#cap-cfg-009)
- 差异 channel\_probe 直接刷新单个供应商，未经过批量刷新结果和清理票据流程。
- 差异 channel\_catalog\_refresh 只返回失败标记等摘要，省略网页使用的错误详情和清理票据。

## CAP-CFG-005

### 查询渠道模型与推理档位

业务操作

查询结果供选择，选中后仍需保存才改配置。

- 需求 [docs/project-management/items/FEAT-022/item.md#refresh-configurations](<../../../docs/project-management/items/FEAT-022/item.md#refresh-configurations>)、[docs/project-management/items/FEAT-022/item.md#edit-active-model](<../../../docs/project-management/items/FEAT-022/item.md#edit-active-model>)
- 网页 模型设置 → 编辑配置 / 编辑 → 查询模型 → 查询结果 · query('discover') · POST /api/model-channels · discover [ui-feishu/shared/features/models/components/ChannelManager.tsx](<../../../ui-feishu/shared/features/models/components/ChannelManager.tsx>)
- MCP cfg\_channel · channel\_discover · 已有共享渠道 modelProviderId [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 createProviderProbe · 解析草稿连接并读取模型和能力 [windows/server/models/provider-probe.mjs](<../../../windows/server/models/provider-probe.mjs>)
- 相关能力 [CAP-CFG-004](CFG.md#cap-cfg-004)、[CAP-CFG-006](CFG.md#cap-cfg-006)、[CAP-CFG-007](CFG.md#cap-cfg-007)、[CAP-CFG-018](CFG.md#cap-cfg-018)
- 差异 网页可查询草稿，MCP 仅复用已存连接。

## CAP-CFG-006

### 测试渠道模型回复

业务操作

使用测试模型请求回复，显示通过或失败原因，保留原默认值。

- 需求 [docs/project-management/items/FEAT-022/item.md#edit-active-model](<../../../docs/project-management/items/FEAT-022/item.md#edit-active-model>)
- 网页 模型设置 → 编辑配置 / 测试配置 → 测试模型 → 测试 · query('test') · POST /api/model-channels · test [ui-feishu/shared/features/models/components/ChannelManager.tsx](<../../../ui-feishu/shared/features/models/components/ChannelManager.tsx>)
- MCP cfg\_channel · channel\_test · 共享渠道 modelProviderId、model [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 createProviderProbe · 所选模型的实际回复 [windows/server/models/provider-probe.mjs](<../../../windows/server/models/provider-probe.mjs>)
- 相关能力 [CAP-CFG-005](CFG.md#cap-cfg-005)、[CAP-CFG-007](CFG.md#cap-cfg-007)
- 差异 网页也能测试编辑中的草稿，MCP 只测试已保存渠道。

## CAP-CFG-007

### 修改渠道名称、默认模型和思考等级

业务操作

受保护且允许改模型的配置仅开放默认模型。保存当前默认渠道时同步全局模型，分别反馈写入和同步结果。

- 需求 [docs/project-management/items/FEAT-022/item.md#edit-active-model](<../../../docs/project-management/items/FEAT-022/item.md#edit-active-model>)、[docs/project-management/items/FEAT-022/item.md#negus-default-task](<../../../docs/project-management/items/FEAT-022/item.md#negus-default-task>)
- 网页 模型设置 → 编辑配置 / 操作 → 编辑 → 名称、默认模型、默认思考等级 → 保存 · open、save · POST /api/model-channels · 普通保存或 saveDefaultModel [ui-feishu/shared/features/models/components/ChannelManager.tsx](<../../../ui-feishu/shared/features/models/components/ChannelManager.tsx>)
- MCP cfg\_channel · channel\_label\_set · modelProviderId、version、label [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- MCP cfg\_channel · channel\_model\_set · 共享渠道 modelProviderId、version、model [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 rename · 按版本只改名称 [windows/server/models/cc-switch-config-service.mjs](<../../../windows/server/models/cc-switch-config-service.mjs>)
- 业务 save · 共享渠道草稿或只改默认模型 [windows/server/models/cc-switch-config-service.mjs](<../../../windows/server/models/cc-switch-config-service.mjs>)
- 业务 saveChannel · 提交渠道变更并同步当前默认项 [windows/server/models/model-defaults-store.mjs](<../../../windows/server/models/model-defaults-store.mjs>)
- 相关能力 [CAP-CFG-002](CFG.md#cap-cfg-002)、[CAP-CFG-003](CFG.md#cap-cfg-003)、[CAP-CFG-006](CFG.md#cap-cfg-006)、[CAP-CFG-018](CFG.md#cap-cfg-018)
- 差异 网页改名提交完整草稿，MCP 走 rename。渠道思考等级没有独立 MCP 写入工具。

## CAP-CFG-008

### 删除单个渠道或申请删除

业务操作 · 助手申请限无凭证、未配置且非当前的共享项。涉及凭证由本人处理。

本人确认删除后刷新列表。助手申请经审批后重新检查目标及版本，再执行删除并回读结果。

- 需求 [docs/project-management/items/FEAT-022/item.md](<../../../docs/project-management/items/FEAT-022/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 模型设置 → 编辑配置 / 操作 → 删除 → 确认 · remove · POST /api/model-channels · delete [ui-feishu/shared/features/models/components/ChannelManager.tsx](<../../../ui-feishu/shared/features/models/components/ChannelManager.tsx>)
- MCP approval\_config · channel\_delete\_request · id、revision 取渠道版本 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- MCP approval · owner\_action\_request · ownerAction=channel\_delete，target 仅公开名称或编号 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- MCP approval · approval\_list · id 查询结果 [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- 业务 checkRemoval · 个人身份、项目根目录、版本和无凭证条件 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 executeApproved · 批准的删除计划 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 removeChannel · 渠道占用状态、共享配置和关联默认值 [windows/server/models/model-channels.mjs](<../../../windows/server/models/model-channels.mjs>)
- 相关能力 [CAP-CFG-003](CFG.md#cap-cfg-003)、[CAP-CFG-009](CFG.md#cap-cfg-009)、[CAP-CFG-018](CFG.md#cap-cfg-018)
- 差异 网页删除只传 id，审批执行额外传 expectedVersion。

## CAP-CFG-009

### 确认清理刷新后为空的渠道

业务操作 · 由本人在刷新结果中确认清理。

网页提交票据，逐项复查版本与目录，显示删除结果。取消则保留配置。

- 需求 [docs/project-management/items/FEAT-022/item.md#refresh-configurations](<../../../docs/project-management/items/FEAT-022/item.md#refresh-configurations>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 刷新配置结果 / 空目录提示 → 确认删除 · remove · POST /api/model-channels/catalog · delete-empty [ui-feishu/shared/features/models/components/ModelCatalogFeedback.tsx](<../../../ui-feishu/shared/features/models/components/ModelCatalogFeedback.tsx>)
- MCP approval\_config · channel\_cleanup\_request · target、revision，仅提案 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- MCP approval · approval\_request · 原动作=channel\_cleanup，target、revision [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- MCP approval · owner\_action\_request · ownerAction=channel\_cleanup，target [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- MCP approval · approval\_list · id 查询本人反馈 [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- 业务 registerApprovals · 清理提案及本人操作请求 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 createModelChannelRoutes · 校验 tickets 并重新探测 [windows/server/models/model-channels.mjs](<../../../windows/server/models/model-channels.mjs>)
- 业务 removeChannel · 仍为空且通过保护检查的渠道 [windows/server/models/model-channels.mjs](<../../../windows/server/models/model-channels.mjs>)
- 相关能力 [CAP-CFG-004](CFG.md#cap-cfg-004)、[CAP-CFG-008](CFG.md#cap-cfg-008)
- 差异 助手申请只记录决定，审批后没有自动调用 delete-empty 的执行链。

## CAP-CFG-010

### 查看图片供应商配置和模型价格

业务操作

查看配置列表和默认项，选择只切换编辑对象。助手可另查当前图片客户端的候选模型与价格。

- 需求 [docs/project-management/items/FEAT-015/item.md](<../../../docs/project-management/items/FEAT-015/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 设置 → 图片生成 / 刷新配置 → 选择图片配置 · run('load')、select · GET /api/settings/image-generation [ui-feishu/shared/features/image-generation/ImageSettings.tsx](<../../../ui-feishu/shared/features/image-generation/ImageSettings.tsx>)
- MCP cfg\_image · image\_config\_list [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- MCP model\_catalog · list\_image\_models · pricing 可选，返回模型及首个候选 [windows/server/external-assistant/output-tools.mjs](<../../../windows/server/external-assistant/output-tools.mjs>)
- 业务 publicImageSettings · 供应商配置摘要、默认编号和修订号 [windows/server/image-generation/image-settings.mjs](<../../../windows/server/image-generation/image-settings.mjs>)
- 业务 createConfiguredImageClient · 图片模型及可选价格 [windows/server/image-generation/configured-image-client.mjs](<../../../windows/server/image-generation/configured-image-client.mjs>)
- 相关能力 [CAP-CFG-011](CFG.md#cap-cfg-011)、[CAP-CFG-012](CFG.md#cap-cfg-012)、[CAP-CFG-013](CFG.md#cap-cfg-013)
- 差异 设置页没有对应 list\_image\_models 的价格查询控件，分组查询使用另一条探测路径。

## CAP-CFG-011

### 切换默认图片供应商

业务操作

选择已有非默认项并提交，按返回快照显示新默认配置。

- 需求 [docs/project-management/items/FEAT-015/item.md](<../../../docs/project-management/items/FEAT-015/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 设置 → 图片生成 / 选择图片配置 → 设为默认配置 · run('default') · POST /api/settings/image-generation · default [ui-feishu/shared/features/image-generation/ImageSettings.tsx](<../../../ui-feishu/shared/features/image-generation/ImageSettings.tsx>)
- MCP cfg\_image · image\_config\_select · id、revision [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 mutate · 配置编号和当前修订号 · runtime/image-settings.json [windows/server/image-generation/image-settings.mjs](<../../../windows/server/image-generation/image-settings.mjs>)
- 相关能力 [CAP-CFG-010](CFG.md#cap-cfg-010)、[CAP-CFG-012](CFG.md#cap-cfg-012)

## CAP-CFG-012

### 添加、复制或编辑图片配置

业务操作 · 账号与密钥只在本人界面填写。

保存供应商名称、连接信息和分组模型，成功后按新快照重新选中配置。

- 需求 [docs/project-management/items/FEAT-015/item.md](<../../../docs/project-management/items/FEAT-015/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 设置 → 图片生成 / 添加配置、复制配置或编辑 → 保存配置 · select、run('save') · POST /api/settings/image-generation · save [ui-feishu/shared/features/image-generation/ImageSettings.tsx](<../../../ui-feishu/shared/features/image-generation/ImageSettings.tsx>)
- 网页 设置 → 图片生成 / 用户 Key、分组 Key · SecretField onChange 更新草稿，保存配置后提交 · POST /api/settings/image-generation · save [ui-feishu/shared/features/image-generation/SettingsFields.tsx](<../../../ui-feishu/shared/features/image-generation/SettingsFields.tsx>)
- MCP cfg\_image · image\_config\_update · id、revision，name 和 model 至少一项 [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- MCP approval · owner\_action\_request · ownerAction=image\_config\_save，target [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 mutate · 按修订号合并配置草稿 · runtime/image-settings.json [windows/server/image-generation/image-settings.mjs](<../../../windows/server/image-generation/image-settings.mjs>)
- 相关能力 [CAP-CFG-010](CFG.md#cap-cfg-010)、[CAP-CFG-011](CFG.md#cap-cfg-011)、[CAP-CFG-013](CFG.md#cap-cfg-013)、[CAP-CFG-014](CFG.md#cap-cfg-014)
- 差异 MCP 直接更新仅覆盖已有项的名称和模型。新增、复制、修改地址及凭证需本人操作。

## CAP-CFG-013

### 查询图片分组模型或测试生图

业务操作 · 测试生图可能产生供应商费用。

查询填充候选模型。测试实际请求生成图片，单独显示成功或错误。

- 需求 [docs/project-management/items/FEAT-015/item.md](<../../../docs/project-management/items/FEAT-015/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 设置 → 图片生成 / 分组模型 → 查询模型、测试生图 · run('discover')、run('test') · POST /api/settings/image-generation · discover 或 test [ui-feishu/shared/features/image-generation/ImageSettings.tsx](<../../../ui-feishu/shared/features/image-generation/ImageSettings.tsx>)
- MCP cfg\_image · image\_config\_probe · 原动作=discover，id，mode=discover；或 原动作=test，id，mode=test [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 resolveDraft · 解析已存供应商或网页草稿 [windows/server/image-generation/image-settings.mjs](<../../../windows/server/image-generation/image-settings.mjs>)
- 业务 createImageSettingsRoutes · 供应商模型列表或测试图片请求 [windows/server/image-generation/routes.mjs](<../../../windows/server/image-generation/routes.mjs>)
- 相关能力 [CAP-CFG-010](CFG.md#cap-cfg-010)、[CAP-CFG-012](CFG.md#cap-cfg-012)
- 差异 网页可测试草稿，助手按已有配置编号探测。

## CAP-CFG-014

### 删除图片配置或申请删除

业务操作 · 带用户编号、用户密钥或分组密钥的配置由本人删除。

删除后重新读取列表。助手申请获批后再次核对修订号并执行。

- 需求 [docs/project-management/items/FEAT-015/item.md](<../../../docs/project-management/items/FEAT-015/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 设置 → 图片生成 / 删除配置 · run('delete') · POST /api/settings/image-generation · delete [ui-feishu/shared/features/image-generation/ImageSettings.tsx](<../../../ui-feishu/shared/features/image-generation/ImageSettings.tsx>)
- MCP approval\_config · image\_config\_delete\_request · id、revision [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- MCP approval · owner\_action\_request · ownerAction=image\_config\_delete，target [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- MCP approval · approval\_list · id 查询结果 [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- 业务 checkRemoval · 核对项目根目录、个人身份、修订号及账号凭证状态 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 executeApproved · 已批准的图片配置删除计划 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 mutate · 目标配置及默认项 · runtime/image-settings.json [windows/server/image-generation/image-settings.mjs](<../../../windows/server/image-generation/image-settings.mjs>)
- 相关能力 [CAP-CFG-010](CFG.md#cap-cfg-010)、[CAP-CFG-012](CFG.md#cap-cfg-012)

## CAP-CFG-015

### 查看和测试 Cloudflare 连接

业务操作

查看工作空间的连接状态。测试读取官方工具清单并返回工具数量。

- 需求 [docs/project-management/items/BUG-025/item.md](<../../../docs/project-management/items/BUG-025/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 设置 → 账号连接 / Cloudflare → 测试连接 · 打开读取状态、run('test') · GET /api/connections/cloudflare、POST 同路径 test [ui-feishu/shared/features/connections/ConnectionsSettings.tsx](<../../../ui-feishu/shared/features/connections/ConnectionsSettings.tsx>)
- MCP cfg\_connection · connection\_status [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- MCP cfg\_connection · connection\_test [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- MCP cfg\_cloudflare · cloudflare\_status · Negus 会话运行身份 [windows/server/connections/connection-tools.mjs](<../../../windows/server/connections/connection-tools.mjs>)
- MCP cfg\_cloudflare · cloudflare\_discover · Negus 会话运行身份，返回工具及输入格式 [windows/server/connections/connection-tools.mjs](<../../../windows/server/connections/connection-tools.mjs>)
- 业务 createCloudflareConnection · status 读取共享授权状态，tools 调用官方工具列表 [windows/server/connections/cloudflare.mjs](<../../../windows/server/connections/cloudflare.mjs>)
- 相关能力 [CAP-CFG-016](CFG.md#cap-cfg-016)、[CAP-CFG-017](CFG.md#cap-cfg-017)
- 差异 会话专用工具与通用状态、测试工具并存，discover 返回清单而非数量。

## CAP-CFG-016

### 列出已连接的云资源

业务操作 · 此项只记录查询。云资源写入需另行授权。

按资源类型读取编号、名称和时间等摘要。未连接时返回 connected=false 和空列表。

- 需求 [docs/project-management/items/BUG-025/item.md](<../../../docs/project-management/items/BUG-025/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- MCP cfg\_connection · cloud\_resource\_list · kind 取 accounts、workers、d1、kv 或 r2 [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- MCP cfg\_cloudflare · cloudflare\_call · 会话运行身份，name、arguments 按已发现的只读工具填写 [windows/server/connections/connection-tools.mjs](<../../../windows/server/connections/connection-tools.mjs>)
- 业务 createCloudflareConnection · status、tools 和 call 访问同一 Cloudflare 连接 [windows/server/connections/cloudflare.mjs](<../../../windows/server/connections/cloudflare.mjs>)
- 相关能力 [CAP-CFG-015](CFG.md#cap-cfg-015)、[CAP-CFG-017](CFG.md#cap-cfg-017)
- 差异 账号连接页没有资源列表。cloud\_resource\_list 限定类型并筛选字段，cloudflare\_call 按官方工具格式调用。

## CAP-CFG-017

### 连接、重新授权或断开 Cloudflare

业务操作 · 助手仅发起本人操作请求，授权、账号选择和解除在本人界面完成。

本人前往官方页面授权，回到 Negus 查看共享连接。断开清除本地授权。

- 需求 [docs/project-management/items/BUG-025/item.md](<../../../docs/project-management/items/BUG-025/item.md>)、[docs/project-management/items/FEAT-006/item.md](<../../../docs/project-management/items/FEAT-006/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 设置 → 账号连接 / Cloudflare → 连接或断开 · run('connect')、run('disconnect') · POST /api/connections/cloudflare，回调 /integrations/cloudflare/callback [ui-feishu/shared/features/connections/ConnectionsSettings.tsx](<../../../ui-feishu/shared/features/connections/ConnectionsSettings.tsx>)
- MCP approval · owner\_action\_request · ownerAction=connection\_connect，target；或 ownerAction=connection\_disconnect，target [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- MCP approval · approval\_list · id 查询本人反馈 [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- 业务 createConnectionRoutes · 浏览器来源、授权回调及断开请求 [windows/server/connections/routes.mjs](<../../../windows/server/connections/routes.mjs>)
- 业务 createCloudflareConnection · connect、callback 和 disconnect 管理工作空间授权 [windows/server/connections/cloudflare.mjs](<../../../windows/server/connections/cloudflare.mjs>)
- 相关能力 [CAP-CFG-015](CFG.md#cap-cfg-015)、[CAP-CFG-016](CFG.md#cap-cfg-016)

## CAP-CFG-018

### 添加、复制渠道及管理渠道凭证

业务操作 · 本人处理凭证和连接地址。请求只填公开名称或编号，删除整项见渠道删除。

已保存的密钥只显示掩码和状态。本人可保留、替换或清空，保存才写入。

- 需求 [docs/project-management/items/FEAT-022/item.md](<../../../docs/project-management/items/FEAT-022/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 模型设置 → 编辑配置 / 添加配置、复制或编辑 → API 地址、替换或清空 → 保存 · open、setDraft、save · POST /api/model-channels [ui-feishu/shared/features/models/components/ChannelManager.tsx](<../../../ui-feishu/shared/features/models/components/ChannelManager.tsx>)
- MCP approval · owner\_action\_request · ownerAction=channel\_save，target；或 ownerAction=credentials\_view，target；或 ownerAction=credentials\_update，target [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- MCP approval · approval\_list · id 查询本人反馈 [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- 业务 save · 共享配置草稿、复制来源及密钥处理方式 [windows/server/models/cc-switch-config-service.mjs](<../../../windows/server/models/cc-switch-config-service.mjs>)
- 相关能力 [CAP-CFG-005](CFG.md#cap-cfg-005)、[CAP-CFG-007](CFG.md#cap-cfg-007)、[CAP-CFG-008](CFG.md#cap-cfg-008)、[CAP-CFG-019](CFG.md#cap-cfg-019)、[CAP-CFG-020](CFG.md#cap-cfg-020)、[CAP-CFG-021](CFG.md#cap-cfg-021)
- 差异 credentials\_view 只提交本人操作请求，渠道编辑页没有已存密钥明文回显入口。

## CAP-CFG-019

### 用临时密钥检查浮生可用模型

业务操作 · 助手只请求本人执行。

本人输入后查询本次可用模型，展示排序结果，不保存本次输入。

- 需求 [docs/project-management/items/FEAT-022/item.md](<../../../docs/project-management/items/FEAT-022/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 项目状态 / 检查模型 → 查询模型 · check · POST /api/fusheng/models/check [ui-feishu/shared/features/project-status/ModelCheckDialog.tsx](<../../../ui-feishu/shared/features/project-status/ModelCheckDialog.tsx>)
- MCP approval · owner\_action\_request · ownerAction=provider\_model\_check，target [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 createModelChannelRoutes · 本次查询的上游模型响应 [windows/server/models/model-channels.mjs](<../../../windows/server/models/model-channels.mjs>)
- 业务 readProviderModels · 解析返回的模型列表 [windows/server/models/provider-model-catalog.mjs](<../../../windows/server/models/provider-model-catalog.mjs>)
- 相关能力 [CAP-CFG-005](CFG.md#cap-cfg-005)、[CAP-CFG-018](CFG.md#cap-cfg-018)

## CAP-CFG-020

### 查看用量账号配置状态和保存账号

业务操作 · 助手只请求本人填写，查询用量不读取令牌明文。

读取是否配置和用户编号，保存后清空输入并刷新用量。

- 需求 [docs/project-management/items/FEAT-011/item.md](<../../../docs/project-management/items/FEAT-011/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 账户用量 / 设置账户令牌或更新账户令牌 → 保存账户令牌 · 打开读取状态、saveCredentials · GET、POST /api/usage/fusheng/credentials [ui-feishu/shared/features/usage-monitor/components/UsageSummaryControl.tsx](<../../../ui-feishu/shared/features/usage-monitor/components/UsageSummaryControl.tsx>)
- MCP approval · owner\_action\_request · ownerAction=usage\_credentials\_set，target [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 credentialStatus · 用量账号配置状态 [windows/server/usage-monitor/fusheng-usage-service.mjs](<../../../windows/server/usage-monitor/fusheng-usage-service.mjs>)
- 业务 saveCredentials · 本人提交的用量账号设置 [windows/server/usage-monitor/fusheng-usage-service.mjs](<../../../windows/server/usage-monitor/fusheng-usage-service.mjs>)
- 相关能力 [CAP-CFG-003](CFG.md#cap-cfg-003)、[CAP-CFG-018](CFG.md#cap-cfg-018)
- 差异 账号路由仅提供状态读取和保存，没有单独删除操作。

## CAP-CFG-021

### 在对话私密输入框保存凭证或取消

业务操作 · 仅本人填写和提交，工具参数只描述所需内容。

请求在指定对话打开私密输入框，本人提交或关闭，普通消息不承载凭证。

- 需求 [docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 当前对话 / 私密输入框 → 保存或关闭 · finish(false)、finish(true) · /api/connections/secret-input?thread=… [ui-feishu/shared/features/conversations/components/SecretInputDialog.tsx](<../../../ui-feishu/shared/features/conversations/components/SecretInputDialog.tsx>)
- MCP request\_secret\_input · thread、kind（google 或 resend）、label、instruction [windows/server/connections/connection-tools.mjs](<../../../windows/server/connections/connection-tools.mjs>)
- MCP approval · owner\_action\_request · ownerAction=secret\_input，target [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 secureInputRoute · 按线程处理私密输入请求和取消 [windows/server/connections/secret-input.mjs](<../../../windows/server/connections/secret-input.mjs>)
- 相关能力 [CAP-CFG-018](CFG.md#cap-cfg-018)
- 差异 request\_secret\_input 限当前运行身份绑定的线程及两种指定类型，owner\_action\_request 只登记本人操作请求。

## CAP-CFG-022

### 查看与启停 Codex 原生技能

业务操作 · 默认使用当前 Codex 环境，开关影响共用所选环境配置的会话。

按环境查看技能名称、说明、启用状态和加载错误数。切换时校验名称与路径，写入后强制刷新并核对开关。

- 需求 [docs/project-management/items/FEAT-001/item.md#native-codex-1212](<../../../docs/project-management/items/FEAT-001/item.md#native-codex-1212>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 设置 → Codex 原生功能 / Codex 环境 → 功能类别 → 技能 → 刷新或切换条目开关 · setProvider、setSection、setRefresh、toggle · GET /api/codex/skills?provider=…&refresh=1、POST /api/codex/skills?provider=… [ui-feishu/shared/features/native-codex/NativeCodexSettings.tsx](<../../../ui-feishu/shared/features/native-codex/NativeCodexSettings.tsx>)
- 网页 对话输入框 / 输入 / 打开命令菜单 → Skills · 仅展示已启用的原生技能 · useNativeSkills · GET /api/codex/skills?provider=… [ui-feishu/shared/features/conversations/components/toolOptions.ts](<../../../ui-feishu/shared/features/conversations/components/toolOptions.ts>)
- MCP cfg\_codex · codex\_skill\_list · provider、refresh 可选 [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- MCP cfg\_codex · codex\_skill\_set · name（目录内唯一名称）、enabled，provider 可选 [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 nativeCodexRoutes · 按 provider 选择客户端，调用 skills/config/write 保存技能开关 [windows/server/execution/native-codex.mjs](<../../../windows/server/execution/native-codex.mjs>)
- 业务 skills · skills/list 读取项目根目录的技能及加载错误 [windows/server/execution/native-codex.mjs](<../../../windows/server/execution/native-codex.mjs>)
- 相关能力 [CAP-CFG-001](CFG.md#cap-cfg-001)、[CAP-CFG-023](CFG.md#cap-cfg-023)
- 差异 网页按名称和路径定位技能。MCP 列表省略路径，设置时按唯一名称补全路径，重名时拒绝切换。

## CAP-CFG-023

### 查看与启停 Codex 原生 Beta 功能

业务操作 · 默认使用当前 Codex 环境，开关影响共用所选环境配置的会话。

按环境查看 Beta 阶段的实验功能。切换后重载配置并读回开关，重启后仍生效。

- 需求 [docs/project-management/items/FEAT-001/item.md#native-codex-1212](<../../../docs/project-management/items/FEAT-001/item.md#native-codex-1212>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 设置 → Codex 原生功能 / Codex 环境 → 功能类别 → 实验功能 → 刷新或切换条目开关 · setProvider、setSection、setRefresh、toggle · GET /api/codex/experiments?provider=…&refresh=1、POST /api/codex/experiments?provider=… [ui-feishu/shared/features/native-codex/NativeCodexSettings.tsx](<../../../ui-feishu/shared/features/native-codex/NativeCodexSettings.tsx>)
- MCP cfg\_codex · codex\_experiment\_list · provider、refresh 可选 [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- MCP cfg\_codex · codex\_experiment\_set · name（目录内唯一名称）、enabled，provider 可选 [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 nativeCodexRoutes · 校验 Beta 名称，通过 config/value/write 更新 features.\<name\> 并重载配置 [windows/server/execution/native-codex.mjs](<../../../windows/server/execution/native-codex.mjs>)
- 业务 betaFeatures · experimentalFeature/list 分页读取并筛选 stage 为 beta 的条目 [windows/server/execution/native-codex.mjs](<../../../windows/server/execution/native-codex.mjs>)
- 相关能力 [CAP-CFG-001](CFG.md#cap-cfg-001)、[CAP-CFG-022](CFG.md#cap-cfg-022)

## CAP-CFG-024

### 申请云资源变更，由本人执行

业务操作 · 助手仅申请和查询。仅本人审批并亲自执行云资源变更。

助手提交云资源对象、版本和原因。本人在网页审批，助手用 approval\_list 按申请编号查询决定。

- 需求 [docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 设置 → 外部助手活动 / 等待本人审批 → 批准或驳回 · 仅处理已提交的申请 · act(review) · GET /api/external-assistant?waiting=…、POST /api/external-assistant [ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx](<../../../ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx>)
- MCP approval\_config · cloud\_change\_request · target、revision、reason [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 registerApprovals · 将 cloud\_change 提案交给 requestApproval，不附执行参数 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 request · 登记项目、发起身份、对象、版本和申请原因 [windows/server/external-assistant/approvals.mjs](<../../../windows/server/external-assistant/approvals.mjs>)
- 业务 externalRoutes · 网页读取待审批列表并提交 review 决定 [windows/server/external-assistant/routes.mjs](<../../../windows/server/external-assistant/routes.mjs>)
- 业务 decide · 核对申请指纹，记录 approved 或 rejected，批准后不自动变更资源 [windows/server/external-assistant/approvals.mjs](<../../../windows/server/external-assistant/approvals.mjs>)
- 相关能力 [CAP-CFG-016](CFG.md#cap-cfg-016)、[CAP-SYS-015](SYS.md#cap-sys-015)、[CAP-SYS-016](SYS.md#cap-sys-016)、[CAP-SYS-017](SYS.md#cap-sys-017)
- 差异 网页没有发起云资源变更申请的控件，审批记录只反映本人决定。
