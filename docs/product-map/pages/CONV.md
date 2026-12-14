# 对话与消息（CONV）

由 validate.mjs 生成，请修改 [领域目录](../catalog/CONV.json)。

| 编号 | 操作 | 别名 | 网页入口 | MCP |
| --- | --- | --- | --- | --- |
| [CAP-CONV-001](#cap-conv-001) | 列出、搜索和置顶会话 | 查找对话、置顶 | 消息列表 / 搜索联系人、对话<br>消息列表 / 查看已归档对话／返回活动对话<br>会话行 / 置顶／取消置顶 | conv\_session · conversation\_list<br>conv\_session · conversation\_search<br>project\_pin |
| [CAP-CONV-002](#cap-conv-002) | 打开会话并翻阅历史 | 打开对话、历史消息 | 消息列表 / 会话行<br>对话正文 / 向上翻阅旧消息 | conv\_delivery · message\_list<br>conv\_delivery · message\_get<br>conv\_delivery · turn\_outputs |
| [CAP-CONV-003](#cap-conv-003) | 新建对话和重命名 | 创建会话、改名 | 消息列表 / 添加 → 新建对话<br>会话行 / 重命名 → 确认名称 | conv\_session · conversation\_create<br>conv\_session · conversation\_rename |
| [CAP-CONV-004](#cap-conv-004) | 发送、重试并查询消息状态 | 发消息、重发、发送状态 | 对话输入框 / 发送／插入发送<br>失败消息 / 重试 | conv\_delivery · message\_submit<br>conv\_delivery · submission\_get<br>conv\_delivery · employee\_message |
| [CAP-CONV-005](#cap-conv-005) | 停止正在执行的回复 | 停止生成、中断回复 | 对话输入框 / 停止当前任务<br>对话详情 / 正在运行 → 停止本轮 | conv\_delivery · execution\_get<br>conv\_delivery · turn\_interrupt |
| [CAP-CONV-006](#cap-conv-006) | 排队和调整后续指令 | 消息队列、排队重试 | 对话输入框 / 加入等候队列<br>等候队列 / 编辑<br>等候队列 / 提前／直接发送／重试／删除 | conv\_delivery · queue\_list<br>conv\_delivery · queue\_add<br>conv\_delivery · queue\_edit<br>conv\_delivery · queue\_move<br>conv\_delivery · queue\_retry<br>conv\_delivery · queue\_dispatch<br>conv\_delivery · queue\_remove |
| [CAP-CONV-007](#cap-conv-007) | 切换对话模型和思考强度 | 切换模型、推理强度 | 对话输入框 / 模型、渠道和思考强度<br>对话详情 / 最后成功发送 | model\_catalog · model\_list<br>conv\_session · conversation\_model\_get<br>conv\_session · conversation\_model\_set<br>conv\_session · conversation\_effort\_set |
| [CAP-CONV-008](#cap-conv-008) | 归档和恢复会话 | 归档对话、取消归档 | 活动会话列表 / 会话菜单 → 归档<br>已归档对话 / 会话菜单 → 恢复 | conv\_session · conversation\_archive\_set |
| [CAP-CONV-009](#cap-conv-009) | 查看对话活动、日程和会话信息 |  | 对话详情 / 活动／日程／会话信息 | conv\_session · conversation\_details |
| [CAP-CONV-010](#cap-conv-010) | 复制完整对话或从指定轮次继续 |  | 会话行更多操作 / 复制 → 创建<br>消息操作 / 从这里继续 | conv\_session · conversation\_copy<br>conv\_session · conversation\_fork |
| [CAP-CONV-011](#cap-conv-011) | 切换渠道时创建新对话续聊 |  | 切换配置弹窗 / 创建新对话 | conv\_session · conversation\_transfer |
| [CAP-CONV-012](#cap-conv-012) | 单独生成对话摘要 |  |  | conv\_session · conversation\_summarize |
| [CAP-CONV-013](#cap-conv-013) | 选择目标并转发完整对话 |  | 会话行更多操作 / 转发<br>转发对话 / 转发 | conv\_forward · forward\_targets<br>conv\_forward · conversation\_forward |
| [CAP-CONV-014](#cap-conv-014) | 转发选中消息的文字 |  | 消息多选栏 / 转发消息<br>转发消息弹窗 / 转发 | conv\_forward · message\_forward |
| [CAP-CONV-015](#cap-conv-015) | 复制单条消息正文 |  | 消息操作 / 复制内容 | conv\_delivery · message\_copy |
| [CAP-CONV-016](#cap-conv-016) | 在当前会话启动项目代码审查 |  | 对话输入框 / 审查当前项目（/review） | approval · conversation\_review |
| [CAP-CONV-017](#cap-conv-017) | 重新编辑历史消息并回退到该轮之前 |  | 历史用户消息 / 重新编辑<br>对话输入框 / 发送修改后的消息 | approval · conversation\_revert\_request |
| [CAP-CONV-018](#cap-conv-018) | 查看上下文用量并设置自动压缩阈值 |  | 对话输入框 / 上下文用量<br>对话输入框 / 自动压缩 | conv\_session · context\_get<br>conv\_session · context\_policy\_set |
| [CAP-CONV-019](#cap-conv-019) | 立即压缩当前对话上下文 |  | 对话输入框 / 立即压缩 | conv\_session · context\_compact |
| [CAP-CONV-020](#cap-conv-020) | 查看、设置、暂停、继续或完成原生目标 |  | 对话目标栏 / 目标摘要<br>对话输入框 / 发送 /goal 和目标内容<br>对话目标栏 / 编辑目标并保存<br>对话目标栏 / 暂停目标或恢复目标 | conv\_session · goal\_get<br>conv\_session · goal\_set |
| [CAP-CONV-021](#cap-conv-021) | 清除当前对话的原生目标 |  | 对话目标栏 / 清除目标或关闭目标提示 | approval · goal\_clear\_request |
| [CAP-CONV-022](#cap-conv-022) | 查看并回答对话中的普通业务选择 |  | 对话提问弹窗 / Codex 需要您的选择<br>对话提问弹窗 / 提交并继续 | conv\_question · question\_get<br>conv\_question · question\_answer |

## CAP-CONV-001

### 列出、搜索和置顶会话

业务操作

切换活动和归档列表，按标题或正文查找。置顶后按置顶时间排序，取消后回到常规顺序。

- 需求 [docs/project-management/items/FEAT-001/从链接进入到最新内容.md#list-sync](<../../../docs/project-management/items/FEAT-001/%E4%BB%8E%E9%93%BE%E6%8E%A5%E8%BF%9B%E5%85%A5%E5%88%B0%E6%9C%80%E6%96%B0%E5%86%85%E5%AE%B9.md#list-sync>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 消息列表 / 搜索联系人、对话 · onQueryChange · GET /api/sessions?search=… [ui-feishu/shared/features/project-directory/components/ConversationList.tsx#L43](<../../../ui-feishu/shared/features/project-directory/components/ConversationList.tsx#L43>)
- 网页 消息列表 / 查看已归档对话／返回活动对话 · setArchiveViewMode [ui-feishu/shared/features/project-directory/components/ConversationList.tsx#L49](<../../../ui-feishu/shared/features/project-directory/components/ConversationList.tsx#L49>)
- 网页 会话行 / 置顶／取消置顶 · onTogglePin · POST /api/project-directory/pin [ui-feishu/shared/features/conversations/components/ConversationActions.tsx#L105](<../../../ui-feishu/shared/features/conversations/components/ConversationActions.tsx#L105>)
- MCP conv\_session · conversation\_list · archive、filter（标题）、cursor、limit [windows/server/external-assistant/conversation-tools.mjs#L39](<../../../windows/server/external-assistant/conversation-tools.mjs#L39>)
- MCP conv\_session · conversation\_search · query（标题或正文）、archive、cursor、limit [windows/server/external-assistant/conversation-tools.mjs#L40](<../../../windows/server/external-assistant/conversation-tools.mjs#L40>)
- MCP project\_pin · thread、pinned=true/false [windows/server/external-assistant/workspace-tools.mjs#L52](<../../../windows/server/external-assistant/workspace-tools.mjs#L52>)
- 业务 searchConversations · 会话正文索引和外部消息 [windows/server/conversations/routes/conversation-history-routes.mjs#L7](<../../../windows/server/conversations/routes/conversation-history-routes.mjs#L7>)
- 业务 sortPinned · 会话行与置顶时间表 [windows/server/project-directory/conversation-order.mjs#L17](<../../../windows/server/project-directory/conversation-order.mjs#L17>)
- 业务 createEmployeeProjectDirectoryRoutes · 目录与置顶修订号 · runtime/conversation-pins.json [windows/server/project-directory/routes.mjs#L8](<../../../windows/server/project-directory/routes.mjs#L8>)
- 差异 网页 useConversationRoster 聚合多个来源并按来源筛选。MCP 按项目分页，conversation\_list 的 filter 只查标题，正文匹配需用 conversation\_search。

## CAP-CONV-002

### 打开会话并翻阅历史

业务操作

打开所选会话，向前翻页时合并旧消息并去重。核对正文、发送者、附件和失败提示，区分读取失败与原消息发送失败。

- 需求 [docs/project-management/items/FEAT-001/从链接进入到最新内容.md#history-merge](<../../../docs/project-management/items/FEAT-001/%E4%BB%8E%E9%93%BE%E6%8E%A5%E8%BF%9B%E5%85%A5%E5%88%B0%E6%9C%80%E6%96%B0%E5%86%85%E5%AE%B9.md#history-merge>)、[docs/project-management/items/FEAT-001/发送与历史的失败提示.md#chat-history-failure-01](<../../../docs/project-management/items/FEAT-001/%E5%8F%91%E9%80%81%E4%B8%8E%E5%8E%86%E5%8F%B2%E7%9A%84%E5%A4%B1%E8%B4%A5%E6%8F%90%E7%A4%BA.md#chat-history-failure-01>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 消息列表 / 会话行 · onOpen · GET /api/session [ui-feishu/shared/features/project-directory/components/ConversationRows.tsx#L112](<../../../ui-feishu/shared/features/project-directory/components/ConversationRows.tsx#L112>)
- 网页 对话正文 / 向上翻阅旧消息 · onLoadOlder → loadOlder · GET /api/session [ui-feishu/shared/features/conversations/components/ChatWorkspace.tsx#L299](<../../../ui-feishu/shared/features/conversations/components/ChatWorkspace.tsx#L299>)
- MCP conv\_delivery · message\_list · thread，按 cursor 或 before 翻页，可按 submissionId 查询 [windows/server/external-assistant/history-tools.mjs#L155](<../../../windows/server/external-assistant/history-tools.mjs#L155>)
- MCP conv\_delivery · message\_get · thread、message [windows/server/external-assistant/history-tools.mjs#L148](<../../../windows/server/external-assistant/history-tools.mjs#L148>)
- MCP conv\_delivery · turn\_outputs · thread、turn [windows/server/external-assistant/history-tools.mjs#L150](<../../../windows/server/external-assistant/history-tools.mjs#L150>)
- 业务 createConversationHistoryRoutes · 会话绑定、分页参数与历史快照 [windows/server/conversations/routes/conversation-history-routes.mjs#L13](<../../../windows/server/conversations/routes/conversation-history-routes.mjs#L13>)
- 业务 readOrdinarySession · 普通线程历史 [windows/server/conversations/routes/conversation-routes.mjs#L61](<../../../windows/server/conversations/routes/conversation-routes.mjs#L61>)
- 业务 readAgentSession · 员工绑定及对应会话历史 [windows/server/conversations/routes/conversation-routes.mjs#L64](<../../../windows/server/conversations/routes/conversation-routes.mjs#L64>)
- 差异 网页合并本地消息与历史。MCP 通过 history-tools.mjs 的 readHistory 读取服务端记录并筛选可见内容，待对照同一旧页的附件、署名与失败状态。

## CAP-CONV-003

### 新建对话和重命名

业务操作

在选定项目创建会话。首轮完成后按首次话题定名，保留手动名称。改名成功后列表显示新标题。

- 需求 [docs/project-management/items/FEAT-001/item.md#chat-title](<../../../docs/project-management/items/FEAT-001/item.md#chat-title>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 消息列表 / 添加 → 新建对话 · onCreate · POST /api/session [ui-feishu/shared/features/project-directory/components/ConversationList.tsx#L42](<../../../ui-feishu/shared/features/project-directory/components/ConversationList.tsx#L42>)
- 网页 会话行 / 重命名 → 确认名称 · 打开重命名对话框并提交 · POST /api/session/name [ui-feishu/shared/features/conversations/components/ConversationActions.tsx#L113](<../../../ui-feishu/shared/features/conversations/components/ConversationActions.tsx#L113>)
- MCP conv\_session · conversation\_create · 普通项目，可选 model、modelProviderId [windows/server/external-assistant/model-tools.mjs#L72](<../../../windows/server/external-assistant/model-tools.mjs#L72>)
- MCP conv\_session · conversation\_rename · thread、title [windows/server/external-assistant/conversation-tools.mjs#L67](<../../../windows/server/external-assistant/conversation-tools.mjs#L67>)
- 业务 createConversationHistoryRoutes · 项目根目录、模型及创建者 [windows/server/conversations/routes/conversation-history-routes.mjs#L13-L85](<../../../windows/server/conversations/routes/conversation-history-routes.mjs#L13-L85>)
- 业务 createSession · 普通会话创建参数 [windows/server/conversations/app-server-conversation-store.mjs#L80](<../../../windows/server/conversations/app-server-conversation-store.mjs#L80>)
- 业务 createConversationCommands · 按会话绑定分派改名 [windows/server/conversations/routes/conversation-commands.mjs#L9-L60](<../../../windows/server/conversations/routes/conversation-commands.mjs#L9-L60>)
- 业务 renameSession · 普通线程编号与新标题 [windows/server/conversations/app-server-conversation-store.mjs#L117](<../../../windows/server/conversations/app-server-conversation-store.mjs#L117>)
- 差异 网页可在创建期间输入，发送时等待真实线程。MCP 创建成功直接返回 threadId，排除员工项目和缺少根目录的项目。

## CAP-CONV-004

### 发送、重试并查询消息状态

业务操作

空闲时开始回复，运行中追加到当前轮次。用提交号核对受理、运行和失败状态，未受理时重试。任务对话默认保留原执行配置，换渠道会报“任务对话须使用原渠道”。

- 需求 [docs/project-management/items/FEAT-001/发送与历史的失败提示.md#chat-send-failure-01](<../../../docs/project-management/items/FEAT-001/%E5%8F%91%E9%80%81%E4%B8%8E%E5%8E%86%E5%8F%B2%E7%9A%84%E5%A4%B1%E8%B4%A5%E6%8F%90%E7%A4%BA.md#chat-send-failure-01>)、[docs/project-management/items/FEAT-001/发送与历史的失败提示.md#task-send-origin-01](<../../../docs/project-management/items/FEAT-001/%E5%8F%91%E9%80%81%E4%B8%8E%E5%8E%86%E5%8F%B2%E7%9A%84%E5%A4%B1%E8%B4%A5%E6%8F%90%E7%A4%BA.md#task-send-origin-01>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 对话输入框 / 发送／插入发送 · submit → onSend · POST /api/session/message [ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L207](<../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L207>)
- 网页 失败消息 / 重试 · onRetry · GET /api/session/submission、POST /api/session/message [ui-feishu/shared/features/conversations/components/MessageActions.tsx#L110](<../../../ui-feishu/shared/features/conversations/components/MessageActions.tsx#L110>)
- MCP conv\_delivery · message\_submit · thread、submissionId、正文或附件，retryUnaccepted=true 重试未受理提交 [windows/server/external-assistant/conversation-tools.mjs#L195](<../../../windows/server/external-assistant/conversation-tools.mjs#L195>)
- MCP conv\_delivery · submission\_get · thread、submissionId [windows/server/external-assistant/conversation-tools.mjs#L156](<../../../windows/server/external-assistant/conversation-tools.mjs#L156>)
- MCP conv\_delivery · employee\_message · employee、正文或附件，仅已打开的员工主对话 [windows/server/external-assistant/conversation-tools.mjs#L200](<../../../windows/server/external-assistant/conversation-tools.mjs#L200>)
- 业务 externalMessages · MCP 提交号、发起人和附件映射后进入共用消息路由 [windows/server/external-assistant/messages.mjs#L22](<../../../windows/server/external-assistant/messages.mjs#L22>)
- 业务 createConversationMessageRoutes · 提交去重、压缩期间排队及状态查询 [windows/server/conversations/routes/conversation-message-routes.mjs#L9](<../../../windows/server/conversations/routes/conversation-message-routes.mjs#L9>)
- 业务 deliverInput · 当前轮次、消息、附件与提交号 [windows/server/conversations/conversation-input.mjs#L22](<../../../windows/server/conversations/conversation-input.mjs#L22>)
- 相关能力 [CAP-CONV-007](CONV.md#cap-conv-007)
- 差异 当前 message\_submit 在 museMessages 和 followUpQueue 同时存在时注册，http/request-handler.mjs 第 93 行传入两者。已核实运行态 MCP 清单共 187 个工具，包含 message\_submit。真实外部接入的最终回执与实际行为仍待验收。
- 差异 submission\_get 将 unknown 转为拒绝。网页按本地发送状态处理重试，任务对话保留配置见 useConversationDelivery.ts 第 157、223 行。发送到已有线程不等于创建后台任务。

## CAP-CONV-005

### 停止正在执行的回复

业务操作 · 按服务端原始发起记录区分来源，另记本次操作者。2026-12-14 已取消按来源分档，仍校验接入和项目归属。

停止指定轮次，关联任务按服务端状态取消，有活动目标时尝试暂停。收到 interrupting 后继续查看执行状态，确认该轮已结束。

- 需求 [docs/project-management/items/FEAT-001/item.md](<../../../docs/project-management/items/FEAT-001/item.md>)、[docs/project-management/items/FEAT-001/发送与历史的失败提示.md#task-send-origin-01](<../../../docs/project-management/items/FEAT-001/%E5%8F%91%E9%80%81%E4%B8%8E%E5%8E%86%E5%8F%B2%E7%9A%84%E5%A4%B1%E8%B4%A5%E6%8F%90%E7%A4%BA.md#task-send-origin-01>)、[docs/project-management/items/FEAT-018/item.md](<../../../docs/project-management/items/FEAT-018/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 对话输入框 / 停止当前任务 · 输入框为空、当前轮次运行且已过提交阶段 · onInterrupt · POST /api/session/interrupt [ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L252](<../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L252>)
- 网页 对话详情 / 正在运行 → 停止本轮 · onStop · POST /api/session/interrupt [ui-feishu/shared/features/status-panel/StatusPanel.tsx#L95](<../../../ui-feishu/shared/features/status-panel/StatusPanel.tsx#L95>)
- MCP conv\_delivery · execution\_get · thread，读取 active 和 turnId [windows/server/external-assistant/conversation-tools.mjs#L148](<../../../windows/server/external-assistant/conversation-tools.mjs#L148>)
- MCP conv\_delivery · turn\_interrupt · thread、turn 必须与当前轮次匹配 [windows/server/external-assistant/conversation-tools.mjs#L150](<../../../windows/server/external-assistant/conversation-tools.mjs#L150>)
- 业务 getStatus · 线程当前执行状态和轮次号 [windows/server/execution/execution-tracker.mjs#L347](<../../../windows/server/execution/execution-tracker.mjs#L347>)
- 业务 createConversationMessageRoutes · 会话绑定、当前轮次、任务关联与目标状态 [windows/server/conversations/routes/conversation-message-routes.mjs#L9-L195](<../../../windows/server/conversations/routes/conversation-message-routes.mjs#L9-L195>)
- 差异 网页在目标两轮之间可直接暂停目标。turn\_interrupt 需要匹配的当前轮次号。待分别核对助手本人、真人及员工自主发起轮次的停止终态。

## CAP-CONV-006

### 排队和调整后续指令

业务操作

正文和附件入队后可调整顺序、取回编辑或删除。直接发送在运行中插入当前轮次，压缩时提示等待，派发失败后可重试。

- 需求 [docs/project-management/items/FEAT-001/发送与历史的失败提示.md#chat-queue-dispatch-01](<../../../docs/project-management/items/FEAT-001/%E5%8F%91%E9%80%81%E4%B8%8E%E5%8E%86%E5%8F%B2%E7%9A%84%E5%A4%B1%E8%B4%A5%E6%8F%90%E7%A4%BA.md#chat-queue-dispatch-01>)、[docs/project-management/items/FEAT-001/item.md#composer-queue-hint-style](<../../../docs/project-management/items/FEAT-001/item.md#composer-queue-hint-style>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 对话输入框 / 加入等候队列 · submit → onQueue · /api/session/queue [ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L206](<../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L206>)
- 网页 等候队列 / 编辑 · onEdit → editQueuedMessage · /api/session/queue [ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L128](<../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L128>)
- 网页 等候队列 / 提前／直接发送／重试／删除 · onMove、onSendNow、onRetry、onRemove · /api/session/queue [ui-feishu/shared/features/conversations/components/FollowUpQueue.tsx#L51](<../../../ui-feishu/shared/features/conversations/components/FollowUpQueue.tsx#L51>)
- MCP conv\_delivery · queue\_list · thread [windows/server/external-assistant/conversation-tools.mjs#L169](<../../../windows/server/external-assistant/conversation-tools.mjs#L169>)
- MCP conv\_delivery · queue\_add · thread、正文或附件，可选 held、modelSettings [windows/server/external-assistant/conversation-tools.mjs#L197](<../../../windows/server/external-assistant/conversation-tools.mjs#L197>)
- MCP conv\_delivery · queue\_edit · thread、item、text [windows/server/external-assistant/conversation-tools.mjs#L211](<../../../windows/server/external-assistant/conversation-tools.mjs#L211>)
- MCP conv\_delivery · queue\_move · （原动作=direction=up，thread、item）或（原动作=direction=down，thread、item） [windows/server/external-assistant/conversation-tools.mjs#L212](<../../../windows/server/external-assistant/conversation-tools.mjs#L212>)
- MCP conv\_delivery · queue\_retry · thread、item [windows/server/external-assistant/conversation-tools.mjs#L213](<../../../windows/server/external-assistant/conversation-tools.mjs#L213>)
- MCP conv\_delivery · queue\_dispatch · （原动作=mode=retry，thread、item）或（原动作=mode=now，thread、item） [windows/server/external-assistant/conversation-tools.mjs#L214](<../../../windows/server/external-assistant/conversation-tools.mjs#L214>)
- MCP conv\_delivery · queue\_remove · thread、item [windows/server/external-assistant/conversation-tools.mjs#L215](<../../../windows/server/external-assistant/conversation-tools.mjs#L215>)
- 业务 createFollowUpQueueRoutes · 按线程和队列项分派写操作，网页读取也走此路由 [windows/server/follow-up-queue/routes.mjs#L15](<../../../windows/server/follow-up-queue/routes.mjs#L15>)
- 业务 list · 两端读取同一线程队列，排除内部回执 [windows/server/follow-up-queue/follow-up-queue-service.mjs#L26](<../../../windows/server/follow-up-queue/follow-up-queue-service.mjs#L26>)
- 业务 enqueue · 提交号、正文、附件和模型 [windows/server/follow-up-queue/follow-up-queue-service.mjs#L131](<../../../windows/server/follow-up-queue/follow-up-queue-service.mjs#L131>)
- 业务 edit · 原项正文 [windows/server/follow-up-queue/follow-up-queue-service.mjs#L162](<../../../windows/server/follow-up-queue/follow-up-queue-service.mjs#L162>)
- 业务 remove · 指定项 [windows/server/follow-up-queue/follow-up-queue-service.mjs#L172](<../../../windows/server/follow-up-queue/follow-up-queue-service.mjs#L172>)
- 业务 move · 原项及移动方向 [windows/server/follow-up-queue/follow-up-queue-service.mjs#L181](<../../../windows/server/follow-up-queue/follow-up-queue-service.mjs#L181>)
- 业务 retry · 失败项 [windows/server/follow-up-queue/follow-up-queue-service.mjs#L189](<../../../windows/server/follow-up-queue/follow-up-queue-service.mjs#L189>)
- 业务 sendNow · 指定项及释放等待标志 [windows/server/follow-up-queue/follow-up-queue-service.mjs#L201](<../../../windows/server/follow-up-queue/follow-up-queue-service.mjs#L201>)
- 差异 网页编辑先恢复正文和附件到输入框并移除原项，MCP queue\_edit 就地修改正文。
- 差异 网页只提供“提前”，queue\_move 还支持下移。queue\_list 直接读服务并额外过滤内部任务结果。
- 差异 queue\_retry 与 queue\_dispatch(mode=retry) 都调用同一 retry 动作，是入口收口候选。

## CAP-CONV-007

### 切换对话模型和思考强度

业务操作

选择先保留在输入框，下次发送时应用。运行期间保留本轮配置。普通对话跨配置发送时确认接续方式，员工主对话直接发送。详情展示最后成功记录。

- 需求 [docs/project-management/items/FEAT-001/对话模型切换.md#model-pick-01](<../../../docs/project-management/items/FEAT-001/%E5%AF%B9%E8%AF%9D%E6%A8%A1%E5%9E%8B%E5%88%87%E6%8D%A2.md#model-pick-01>)、[docs/project-management/items/FEAT-001/对话模型切换.md#model-restore-01](<../../../docs/project-management/items/FEAT-001/%E5%AF%B9%E8%AF%9D%E6%A8%A1%E5%9E%8B%E5%88%87%E6%8D%A2.md#model-restore-01>)、[docs/project-management/items/FEAT-022/item.md](<../../../docs/project-management/items/FEAT-022/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 对话输入框 / 模型、渠道和思考强度 · onModelChange、onReasoningEffortChange · 发送时按需提交 /api/session/model 或 /api/session/reasoning-effort [ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L333](<../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L333>)
- 网页 对话详情 / 最后成功发送 · 已有成功记录 · 读取 contextStatus.lastSuccessfulSettings [ui-feishu/shared/features/conversations/components/ConversationDetails.tsx#L13](<../../../ui-feishu/shared/features/conversations/components/ConversationDetails.tsx#L13>)
- MCP model\_catalog · model\_list · includeUnavailable 可包含不可用模型 [windows/server/external-assistant/model-tools.mjs#L35](<../../../windows/server/external-assistant/model-tools.mjs#L35>)
- MCP conv\_session · conversation\_model\_get · thread，查询当前、下次和最后成功设置 [windows/server/external-assistant/model-tools.mjs#L56](<../../../windows/server/external-assistant/model-tools.mjs#L56>)
- MCP conv\_session · conversation\_model\_set · thread、model、modelProviderId，可选 effort [windows/server/external-assistant/model-tools.mjs#L60](<../../../windows/server/external-assistant/model-tools.mjs#L60>)
- MCP conv\_session · conversation\_effort\_set · thread、effort [windows/server/external-assistant/conversation-tools.mjs#L85](<../../../windows/server/external-assistant/conversation-tools.mjs#L85>)
- 业务 createConversationSettingsRoutes · 运行状态校验及普通会话、员工主对话配置分派 [windows/server/conversations/routes/conversation-settings-routes.mjs#L4](<../../../windows/server/conversations/routes/conversation-settings-routes.mjs#L4>)
- 业务 updateModel · 普通线程渠道与推理设置，任务线程校验原渠道 [windows/server/conversations/provider-models.mjs#L112](<../../../windows/server/conversations/provider-models.mjs#L112>)
- 业务 getModelSelection · 会话选择及成功记录 [windows/server/conversations/provider-history.mjs#L180](<../../../windows/server/conversations/provider-history.mjs#L180>)
- 相关能力 [CAP-CFG-001](CFG.md#cap-cfg-001)
- 差异 网页 useConversationModel.ts 第 116 行暂存选择，MCP 两个设置工具直接提交服务端，运行中会被拒绝。详情只读，MCP 查询不包含浏览器草稿。

## CAP-CONV-008

### 归档和恢复会话

业务操作 · 员工主对话禁止归档，旧记录允许恢复。

归档后从活动列表移除并保留正文，归档视图只读，恢复后回到活动列表。运行中归档会提示先完成任务。

- 需求 [docs/project-management/items/FEAT-014/item.md](<../../../docs/project-management/items/FEAT-014/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 活动会话列表 / 会话菜单 → 归档 · 排除员工主对话 · onArchive · POST /api/session/archive [ui-feishu/shared/features/conversations/components/ConversationActions.tsx#L116](<../../../ui-feishu/shared/features/conversations/components/ConversationActions.tsx#L116>)
- 网页 已归档对话 / 会话菜单 → 恢复 · 含历史已归档员工主对话 · onArchive · POST /api/session/unarchive [ui-feishu/shared/features/conversations/components/ConversationActions.tsx#L116](<../../../ui-feishu/shared/features/conversations/components/ConversationActions.tsx#L116>)
- MCP conv\_session · conversation\_archive\_set · （原动作=archived=true，thread）或（原动作=archived=false，thread） [windows/server/external-assistant/conversation-tools.mjs#L87](<../../../windows/server/external-assistant/conversation-tools.mjs#L87>)
- 业务 createConversationCommands · 运行状态、员工主对话绑定与归档方向 [windows/server/conversations/routes/conversation-commands.mjs#L9-L185](<../../../windows/server/conversations/routes/conversation-commands.mjs#L9-L185>)
- 业务 archiveSession · 普通线程归档 [windows/server/conversations/app-server-conversation-store.mjs#L196](<../../../windows/server/conversations/app-server-conversation-store.mjs#L196>)
- 业务 unarchiveSession · 普通线程恢复 [windows/server/conversations/app-server-conversation-store.mjs#L204](<../../../windows/server/conversations/app-server-conversation-store.mjs#L204>)
- 差异 网页 ConversationRows.tsx 第 172 行允许旧员工主对话显示恢复。MCP 先从 archived(p) 匹配线程，待核对历史员工主对话能否进入该集合。

## CAP-CONV-009

### 查看对话活动、日程和会话信息

业务操作 · MCP 任务分区按调用者可见任务过滤。

切换页签查看活动、话题、任务和日程。MCP 按分区分页读取，info 直接返回会话信息和运行状态。

- 需求 [docs/project-management/items/FEAT-001/对话详情.md](<../../../docs/project-management/items/FEAT-001/%E5%AF%B9%E8%AF%9D%E8%AF%A6%E6%83%85.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 对话详情 / 活动／日程／会话信息 · select · GET /api/session/status-panel [ui-feishu/shared/features/status-panel/StatusPanel.tsx#L87](<../../../ui-feishu/shared/features/status-panel/StatusPanel.tsx#L87>)
- MCP conv\_session · conversation\_details · thread、section（activity、topics、tasks、schedules、info）、offset、limit [windows/server/external-assistant/conversation-tools.mjs#L100](<../../../windows/server/external-assistant/conversation-tools.mjs#L100>)
- 业务 statusPanelRoute · 按会话读取活动、话题、任务和日程 [windows/server/status-panel/route.mjs#L9](<../../../windows/server/status-panel/route.mjs#L9>)
- 相关能力 [CAP-CONV-002](CONV.md#cap-conv-002)、[CAP-SYS-018](SYS.md#cap-sys-018)

## CAP-CONV-010

### 复制完整对话或从指定轮次继续

业务操作 · 复制校验会话发送权限或群可见性。分支限当前项目，运行中的当前轮次禁止分支。

复制单聊或群聊的完整历史，或从已完成轮次建立分支。新对话显示截至所选位置的前文，后续消息独立保存。

- 需求 [docs/project-management/items/FEAT-001/item.md#copy-history-identity](<../../../docs/project-management/items/FEAT-001/item.md#copy-history-identity>)、[docs/project-management/items/FEAT-024/item.md](<../../../docs/project-management/items/FEAT-024/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 会话行更多操作 / 复制 → 创建 · copy · POST /api/session/copy [ui-feishu/shared/features/conversations/components/ConversationActions.tsx#L126](<../../../ui-feishu/shared/features/conversations/components/ConversationActions.tsx#L126>)
- 网页 消息操作 / 从这里继续 · onFork · POST /api/session/fork [ui-feishu/shared/features/conversations/components/MessageActions.tsx#L90](<../../../ui-feishu/shared/features/conversations/components/MessageActions.tsx#L90>)
- MCP conv\_session · conversation\_copy · thread 与 room 二选一，可选 title [windows/server/external-assistant/conversation-tools.mjs#L69](<../../../windows/server/external-assistant/conversation-tools.mjs#L69>)
- MCP conv\_session · conversation\_fork · thread、turn（映射为 lastTurnId） [windows/server/external-assistant/conversation-tools.mjs#L82](<../../../windows/server/external-assistant/conversation-tools.mjs#L82>)
- 业务 createConversationCommands · 复制完整记录，分支按 lastTurnId 选择快照或原生分支 [windows/server/conversations/routes/conversation-commands.mjs#L90](<../../../windows/server/conversations/routes/conversation-commands.mjs#L90>)
- 业务 withCopyHistory · 以历史记录创建独立副本 [windows/server/conversations/conversation-copy.mjs#L9](<../../../windows/server/conversations/conversation-copy.mjs#L9>)
- 业务 forkSession · 按轮次创建原生分支 [windows/server/conversations/app-server-conversation-store.mjs#L179](<../../../windows/server/conversations/app-server-conversation-store.mjs#L179>)
- 相关能力 [CAP-CONV-002](CONV.md#cap-conv-002)、[CAP-CONV-011](CONV.md#cap-conv-011)

## CAP-CONV-011

### 切换渠道时创建新对话续聊

业务操作 · 限本项目空闲普通会话。员工对话由员工详情切换模型。

选定目标模型后确认创建，带原历史打开新对话。继续当前会话走原对话的模型切换流程。

- 需求 [docs/project-management/items/FEAT-001/对话模型切换.md#model-pick-01](<../../../docs/project-management/items/FEAT-001/%E5%AF%B9%E8%AF%9D%E6%A8%A1%E5%9E%8B%E5%88%87%E6%8D%A2.md#model-pick-01>)、[docs/project-management/items/FEAT-001/item.md#copy-history-identity](<../../../docs/project-management/items/FEAT-001/item.md#copy-history-identity>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 切换配置弹窗 / 创建新对话 · confirmProviderSwitch · POST /api/session/provider-copy [ui-feishu/shared/features/conversations/components/ProviderSwitchDialog.tsx#L44](<../../../ui-feishu/shared/features/conversations/components/ProviderSwitchDialog.tsx#L44>)
- MCP conv\_session · conversation\_transfer · thread、model、可选 effort [windows/server/external-assistant/conversation-tools.mjs#L83](<../../../windows/server/external-assistant/conversation-tools.mjs#L83>)
- 业务 createConversationCommands · 校验会话状态并按 requestId 复用创建请求 [windows/server/conversations/routes/conversation-commands.mjs#L142](<../../../windows/server/conversations/routes/conversation-commands.mjs#L142>)
- 业务 transfer · 将历史和模型配置交给 createFromProvider [windows/server/conversations/routes/conversation-commands.mjs#L40](<../../../windows/server/conversations/routes/conversation-commands.mjs#L40>)
- 相关能力 [CAP-CONV-007](CONV.md#cap-conv-007)、[CAP-CONV-010](CONV.md#cap-conv-010)

## CAP-CONV-012

### 单独生成对话摘要

业务操作 · 读取授权会话，生成摘要消耗模型额度。

读取来源对话并调用模型返回摘要。复制和转发均不触发此操作。

- 需求 [docs/project-management/items/FEAT-024/item.md](<../../../docs/project-management/items/FEAT-024/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- MCP conv\_session · conversation\_summarize · thread [windows/server/external-assistant/conversation-tools.mjs#L222](<../../../windows/server/external-assistant/conversation-tools.mjs#L222>)
- 业务 createConversationForwardRoutes · POST /api/conversation-summary 接收 threadId [windows/server/conversation-forward/routes.mjs#L2](<../../../windows/server/conversation-forward/routes.mjs#L2>)
- 业务 summarize · 读取来源消息并交给摘要服务 [windows/server/conversation-forward/conversation-forward-service.mjs#L79](<../../../windows/server/conversation-forward/conversation-forward-service.mjs#L79>)
- 相关能力 [CAP-CONV-013](CONV.md#cap-conv-013)
- 差异 当前 ui-feishu 未找到调用独立摘要路由的网页控件。

## CAP-CONV-013

### 选择目标并转发完整对话

业务操作 · MCP 候选仅列本项目可发送的其他会话。跨项目投递须本人审批，执行前核对快照和目标。

排除来源会话，选择目标后生成 Markdown 原文快照，作为附件排队投递。入队回执与目标助手回复分开。

- 需求 [docs/project-management/items/FEAT-024/item.md](<../../../docs/project-management/items/FEAT-024/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 会话行更多操作 / 转发 · openForward · GET /api/conversation-forward/targets [ui-feishu/shared/features/conversations/components/ConversationActions.tsx#L114](<../../../ui-feishu/shared/features/conversations/components/ConversationActions.tsx#L114>)
- 网页 转发对话 / 转发 · forward · POST /api/conversation-forward [ui-feishu/shared/features/conversations/components/ConversationActions.tsx#L145](<../../../ui-feishu/shared/features/conversations/components/ConversationActions.tsx#L145>)
- MCP conv\_forward · forward\_targets · thread [windows/server/external-assistant/conversation-tools.mjs#L216](<../../../windows/server/external-assistant/conversation-tools.mjs#L216>)
- MCP conv\_forward · conversation\_forward · thread、targetThread、可选 targetProject [windows/server/external-assistant/history-tools.mjs#L123](<../../../windows/server/external-assistant/history-tools.mjs#L123>)
- 业务 listTargets · 读取候选会话 [windows/server/conversation-forward/conversation-forward-service.mjs#L13](<../../../windows/server/conversation-forward/conversation-forward-service.mjs#L13>)
- 业务 transcript · 生成来源快照及校验值 [windows/server/conversation-forward/conversation-forward-service.mjs#L56](<../../../windows/server/conversation-forward/conversation-forward-service.mjs#L56>)
- 业务 forward · 复核目标并按请求编号投递快照 [windows/server/conversation-forward/conversation-forward-service.mjs#L81](<../../../windows/server/conversation-forward/conversation-forward-service.mjs#L81>)
- 相关能力 [CAP-CONV-006](CONV.md#cap-conv-006)、[CAP-CONV-012](CONV.md#cap-conv-012)、[CAP-CONV-014](CONV.md#cap-conv-014)
- 差异 按 FEAT-024 当前定义，转发的是完整可见对话的原文快照，不调用摘要模型。独立摘要由 CAP-CONV-012 的 conversation\_summarize 承担。旧口径“转发摘要”不作为本能力的独立动作。

## CAP-CONV-014

### 转发选中消息的文字

业务操作 · 跨项目需本人批准并复核内容与目标。

按原消息顺序拼接文字，保留来源，不带附件。网页打开目标单聊并填入草稿，用户确认后发送。

- 需求 [docs/project-management/items/FEAT-024/item.md](<../../../docs/project-management/items/FEAT-024/item.md>)、[docs/project-management/items/FEAT-001/item.md](<../../../docs/project-management/items/FEAT-001/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 消息多选栏 / 转发消息 · onForward [ui-feishu/shared/features/conversations/components/MessageSelectionBar.tsx#L7](<../../../ui-feishu/shared/features/conversations/components/MessageSelectionBar.tsx#L7>)
- 网页 转发消息弹窗 / 转发 · onForward · GET /api/session?threadId=… [ui-feishu/shared/features/conversations/components/ForwardMessageDialog.tsx#L62](<../../../ui-feishu/shared/features/conversations/components/ForwardMessageDialog.tsx#L62>)
- MCP conv\_forward · message\_forward · thread、messages（1 至 100 条）、targetThread 或 targetRoom、可选 targetProject [windows/server/external-assistant/history-tools.mjs#L121](<../../../windows/server/external-assistant/history-tools.mjs#L121>)
- 业务 composeForwardedMessages · 两端共用文字排序与拼接 [windows/server/conversation-forward/selection.mjs#L20](<../../../windows/server/conversation-forward/selection.mjs#L20>)
- 业务 forward · 核对消息和目标后提交单聊或群消息 [windows/server/external-assistant/history-tools.mjs#L37](<../../../windows/server/external-assistant/history-tools.mjs#L37>)
- 相关能力 [CAP-CONV-004](CONV.md#cap-conv-004)、[CAP-CONV-013](CONV.md#cap-conv-013)
- 差异 网页 ChatWorkspace 的 forward 读取目标并填入草稿，MCP 直接提交消息，最终发送步骤不同。

## CAP-CONV-015

### 复制单条消息正文

业务操作 · 限可读取的单聊或群聊消息。网页在本地复制，无独立 HTTP 路由。

按展示规则提取正文，保留 Markdown、代码和换行。网页写入剪贴板，MCP 返回 text。

- 需求 [docs/project-management/items/FEAT-001/item.md](<../../../docs/project-management/items/FEAT-001/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 消息操作 / 复制内容 · handleCopy [ui-feishu/shared/features/conversations/components/MessageActions.tsx#L62](<../../../ui-feishu/shared/features/conversations/components/MessageActions.tsx#L62>)
- MCP conv\_delivery · message\_copy · message、thread 或 room [windows/server/external-assistant/file-tools.mjs#L90](<../../../windows/server/external-assistant/file-tools.mjs#L90>)
- 业务 presentConversationMessage · 提取消息展示文本 [windows/server/media/heartbeat-text.mjs#L74](<../../../windows/server/media/heartbeat-text.mjs#L74>)
- 相关能力 [CAP-CONV-002](CONV.md#cap-conv-002)、[CAP-CONV-014](CONV.md#cap-conv-014)

## CAP-CONV-016

### 在当前会话启动项目代码审查

业务操作 · MCP 限当前项目会话，须本人审批。会话忙时拒绝启动。

单独发送 /review 后在当前会话启动原生审查。助手申请获批后才执行。

- 需求 [docs/project-management/items/FEAT-001/item.md](<../../../docs/project-management/items/FEAT-001/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 对话输入框 / 审查当前项目（/review） · onReview · POST /api/session/review [ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L192](<../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L192>)
- MCP approval · conversation\_review · thread [windows/server/external-assistant/conversation-tools.mjs#L68](<../../../windows/server/external-assistant/conversation-tools.mjs#L68>)
- 业务 executeApproved · 本人批准后调用原会话命令路由 [windows/server/external-assistant/approval-tools.mjs#L50](<../../../windows/server/external-assistant/approval-tools.mjs#L50>)
- 业务 createConversationCommands · 检查运行状态，按绑定调用员工或普通会话审查 [windows/server/conversations/routes/conversation-commands.mjs#L64](<../../../windows/server/conversations/routes/conversation-commands.mjs#L64>)
- 业务 reviewSession · 向原生线程提交 review/start [windows/server/conversations/app-server-conversation-store.mjs#L293](<../../../windows/server/conversations/app-server-conversation-store.mjs#L293>)
- 相关能力 [CAP-CONV-005](CONV.md#cap-conv-005)

## CAP-CONV-017

### 重新编辑历史消息并回退到该轮之前

业务操作 · 会话须空闲。MCP 提交带理由的申请，由本人审批后执行回退。

点击重新编辑后可以取消。发送修改内容时先回退到原轮次之前，再提交新消息。

- 需求 [docs/project-management/items/FEAT-001/item.md](<../../../docs/project-management/items/FEAT-001/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 历史用户消息 / 重新编辑 · onEdit [ui-feishu/shared/features/conversations/components/MessageActions.tsx#L76](<../../../ui-feishu/shared/features/conversations/components/MessageActions.tsx#L76>)
- 网页 对话输入框 / 发送修改后的消息 · sendMessage · POST /api/session/revert [ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts#L156](<../../../ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts#L156>)
- MCP approval · conversation\_revert\_request · thread、beforeTurn、reason [windows/server/external-assistant/approval-tools.mjs#L129](<../../../windows/server/external-assistant/approval-tools.mjs#L129>)
- 业务 executeApproved · 本人批准后调用原会话命令路由 [windows/server/external-assistant/approval-tools.mjs#L50](<../../../windows/server/external-assistant/approval-tools.mjs#L50>)
- 业务 createConversationCommands · 按 beforeTurnId 回退并清理已完成消息缓存 [windows/server/conversations/routes/conversation-commands.mjs#L76](<../../../windows/server/conversations/routes/conversation-commands.mjs#L76>)
- 业务 revertSession · 向原生线程提交 thread/revert [windows/server/conversations/app-server-conversation-store.mjs#L283](<../../../windows/server/conversations/app-server-conversation-store.mjs#L283>)
- 相关能力 [CAP-CONV-004](CONV.md#cap-conv-004)、[CAP-CONV-005](CONV.md#cap-conv-005)
- 差异 MCP 获批后只执行回退，发送修改内容需另行调用消息发送操作。

## CAP-CONV-018

### 查看上下文用量并设置自动压缩阈值

业务操作 · 仅限授权项目内的当前会话。

打开对话查看已有用量和窗口容量，展开后选择 70%、80%、90% 或关闭。

- 需求 [docs/project-management/items/FEAT-001/item.md#f001-ea8edfb13](<../../../docs/project-management/items/FEAT-001/item.md#f001-ea8edfb13>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 对话输入框 / 上下文用量 · setOpen · GET /api/session?view=1 [ui-feishu/shared/features/context-management/components/ContextControl.tsx#L62](<../../../ui-feishu/shared/features/context-management/components/ContextControl.tsx#L62>)
- 网页 对话输入框 / 自动压缩 · onThresholdChange · POST /api/session/context/settings [ui-feishu/shared/features/context-management/components/ContextControl.tsx#L96](<../../../ui-feishu/shared/features/context-management/components/ContextControl.tsx#L96>)
- MCP conv\_session · context\_get · thread [windows/server/external-assistant/conversation-tools.mjs#L128](<../../../windows/server/external-assistant/conversation-tools.mjs#L128>)
- MCP conv\_session · context\_policy\_set · thread、threshold（50 至 95 的整数或 null） [windows/server/external-assistant/conversation-tools.mjs#L88](<../../../windows/server/external-assistant/conversation-tools.mjs#L88>)
- 业务 createConversationSettingsRoutes · MCP 通过 GET /api/session/context 读取网页会话快照中的同一线程状态 [windows/server/conversations/routes/conversation-settings-routes.mjs#L82](<../../../windows/server/conversations/routes/conversation-settings-routes.mjs#L82>)
- 业务 load · 读取用量、窗口、压缩阶段与策略 [windows/server/context-management/context-management-service.mjs#L136](<../../../windows/server/context-management/context-management-service.mjs#L136>)
- 业务 setThreshold · 持久化阈值并检查是否触发压缩 [windows/server/context-management/context-management-service.mjs#L170](<../../../windows/server/context-management/context-management-service.mjs#L170>)
- 相关能力 [CAP-CONV-019](CONV.md#cap-conv-019)
- 差异 网页提供三档百分比，MCP 支持范围内的其他整数。工具说明称 null 恢复默认，网页和服务按关闭处理。

## CAP-CONV-019

### 立即压缩当前对话上下文

业务操作 · 仅限有操作权限的项目会话。

空闲时开始压缩，运行时显示“任务完成后压缩”。通过上下文状态查看进度和完成后的用量。

- 需求 [docs/project-management/items/FEAT-001/item.md#f001-ea8edfb13](<../../../docs/project-management/items/FEAT-001/item.md#f001-ea8edfb13>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 对话输入框 / 立即压缩 · onCompact · POST /api/session/context/compact [ui-feishu/shared/features/context-management/components/ContextControl.tsx#L80](<../../../ui-feishu/shared/features/context-management/components/ContextControl.tsx#L80>)
- MCP conv\_session · context\_compact · thread [windows/server/external-assistant/conversation-tools.mjs#L90](<../../../windows/server/external-assistant/conversation-tools.mjs#L90>)
- 业务 createConversationSettingsRoutes · 校验会话并返回 202 和当前阶段 [windows/server/conversations/routes/conversation-settings-routes.mjs#L106](<../../../windows/server/conversations/routes/conversation-settings-routes.mjs#L106>)
- 业务 requestCompaction · 启动或排队，已排队或压缩中时返回现有状态 [windows/server/context-management/context-management-service.mjs#L98](<../../../windows/server/context-management/context-management-service.mjs#L98>)
- 相关能力 [CAP-CONV-018](CONV.md#cap-conv-018)

## CAP-CONV-020

### 查看、设置、暂停、继续或完成原生目标

业务操作 · 仅限授权会话。MCP 替换未完成目标须本人审批。

在原对话查看目标和进度，设置或编辑目标后可暂停、继续。完成后保留目标提示。

- 需求 [docs/project-management/items/FEAT-018/item.md](<../../../docs/project-management/items/FEAT-018/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 对话目标栏 / 目标摘要 · GoalControl · GET /api/session?view=1 [ui-feishu/shared/features/goals/components/GoalControl.tsx#L70](<../../../ui-feishu/shared/features/goals/components/GoalControl.tsx#L70>)
- 网页 对话输入框 / 发送 /goal 和目标内容 · onSetGoal · POST /api/session/goal [ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L238](<../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L238>)
- 网页 对话目标栏 / 编辑目标并保存 · save · POST /api/session/goal [ui-feishu/shared/features/goals/components/GoalControl.tsx#L86](<../../../ui-feishu/shared/features/goals/components/GoalControl.tsx#L86>)
- 网页 对话目标栏 / 暂停目标或恢复目标 · onStatusChange · POST /api/session/goal [ui-feishu/shared/features/goals/components/GoalControl.tsx#L77](<../../../ui-feishu/shared/features/goals/components/GoalControl.tsx#L77>)
- MCP conv\_session · goal\_get · thread [windows/server/external-assistant/conversation-tools.mjs#L127](<../../../windows/server/external-assistant/conversation-tools.mjs#L127>)
- MCP conv\_session · goal\_set · thread、objective、files、budget、state（active、paused、complete），目标、预算或状态至少一项，附件随目标提交 [windows/server/external-assistant/conversation-tools.mjs#L91](<../../../windows/server/external-assistant/conversation-tools.mjs#L91>)
- 业务 createConversationInteractionRoutes · GET /api/session/goal 读取目标，POST 在线程锁内检查替换并更新 [windows/server/conversations/routes/conversation-interaction-routes.mjs#L76](<../../../windows/server/conversations/routes/conversation-interaction-routes.mjs#L76>)
- 业务 getGoal · 读取原生目标、预算与消耗 [windows/server/conversations/app-server-conversation-store.mjs#L298](<../../../windows/server/conversations/app-server-conversation-store.mjs#L298>)
- 业务 setGoal · 提交目标、状态或预算，设置目标或恢复时唤醒线程 [windows/server/conversations/app-server-conversation-store.mjs#L305](<../../../windows/server/conversations/app-server-conversation-store.mjs#L305>)
- 相关能力 [CAP-CONV-021](CONV.md#cap-conv-021)、[CAP-SYS-015](SYS.md#cap-sys-015)
- 差异 MCP 支持设置预算和主动标记完成，网页目标栏未提供这两项控件。

## CAP-CONV-021

### 清除当前对话的原生目标

业务操作 · 本人可在网页直接清除。MCP 提交带理由的申请，须本人确认后执行。

点击目标栏叉号清除目标。助手申请获批并执行后，原对话回到无目标状态。

- 需求 [docs/project-management/items/FEAT-018/item.md](<../../../docs/project-management/items/FEAT-018/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 对话目标栏 / 清除目标或关闭目标提示 · onClear · DELETE /api/session/goal [ui-feishu/shared/features/goals/components/GoalControl.tsx#L76](<../../../ui-feishu/shared/features/goals/components/GoalControl.tsx#L76>)
- MCP approval · goal\_clear\_request · thread、reason [windows/server/external-assistant/approval-tools.mjs#L128](<../../../windows/server/external-assistant/approval-tools.mjs#L128>)
- 业务 executeApproved · 本人批准后调用同一目标删除路由 [windows/server/external-assistant/approval-tools.mjs#L50](<../../../windows/server/external-assistant/approval-tools.mjs#L50>)
- 业务 createConversationInteractionRoutes · 核验目标所属会话并执行清除 [windows/server/conversations/routes/conversation-interaction-routes.mjs#L170](<../../../windows/server/conversations/routes/conversation-interaction-routes.mjs#L170>)
- 业务 clearGoal · 提交 thread/goal/clear [windows/server/conversations/app-server-conversation-store.mjs#L314](<../../../windows/server/conversations/app-server-conversation-store.mjs#L314>)
- 相关能力 [CAP-CONV-020](CONV.md#cap-conv-020)、[CAP-SYS-015](SYS.md#cap-sys-015)

## CAP-CONV-022

### 查看并回答对话中的普通业务选择

业务操作 · MCP 仅查看授权会话的普通问题，含保密题的整组请求不返回。仅发起该轮次的助手可回答当前请求。

逐题选择选项或按提示自填，全部答完后提交，原轮次继续执行。

- 需求 [docs/project-management/items/FEAT-001/item.md#f001-6b43e7e4f](<../../../docs/project-management/items/FEAT-001/item.md#f001-6b43e7e4f>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 对话提问弹窗 / Codex 需要您的选择 · UserInputDialog · GET /api/session?view=1 [ui-feishu/shared/features/conversations/components/UserInputDialog.tsx#L42](<../../../ui-feishu/shared/features/conversations/components/UserInputDialog.tsx#L42>)
- 网页 对话提问弹窗 / 提交并继续 · onSubmit · POST /api/session/user-input [ui-feishu/shared/features/conversations/components/UserInputDialog.tsx#L49](<../../../ui-feishu/shared/features/conversations/components/UserInputDialog.tsx#L49>)
- MCP conv\_question · question\_get · thread [windows/server/external-assistant/conversation-tools.mjs#L133](<../../../windows/server/external-assistant/conversation-tools.mjs#L133>)
- MCP conv\_question · question\_answer · thread、question（当前 requestId）、choices（题目 ID 到选项文字或自填内容的映射） [windows/server/external-assistant/conversation-tools.mjs#L134](<../../../windows/server/external-assistant/conversation-tools.mjs#L134>)
- 业务 createConversationInteractionRoutes · GET /api/session/user-input 读取问题，POST 校验请求编号、逐题答案和有效选项 [windows/server/conversations/routes/conversation-interaction-routes.mjs#L8](<../../../windows/server/conversations/routes/conversation-interaction-routes.mjs#L8>)
- 业务 getPendingUserInput · 读取当前线程待答请求 [windows/server/conversations/app-server-conversation-store.mjs#L332](<../../../windows/server/conversations/app-server-conversation-store.mjs#L332>)
- 业务 respondToUserInput · 将答案交回原请求 [windows/server/conversations/app-server-conversation-store.mjs#L336](<../../../windows/server/conversations/app-server-conversation-store.mjs#L336>)
- 相关能力 [CAP-CONV-004](CONV.md#cap-conv-004)
