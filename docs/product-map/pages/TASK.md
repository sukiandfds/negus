# 员工与任务（TASK）

由 validate.mjs 生成，请修改 [领域目录](../catalog/TASK.json)。

| 编号 | 操作 | 别名 | 网页入口 | MCP |
| --- | --- | --- | --- | --- |
| [CAP-TASK-001](#cap-task-001) | 查看员工目录和岗位 |  | 消息 / 员工 | employee · employee\_list |
| [CAP-TASK-002](#cap-task-002) | 查看员工状态和当前进度 |  | 员工对话详情 / 员工能力面板 | employee · employee\_status |
| [CAP-TASK-003](#cap-task-003) | 打开或复用员工长期单聊 |  | 消息 / 员工 → 员工行<br>项目管理概览 / 与项目经理讨论 | employee · employee\_open |
| [CAP-TASK-005](#cap-task-005) | 设置员工渠道、模型和思考强度 |  | 员工单聊 / 输入框 → 模型和思考强度 | employee · employee\_model\_set |
| [CAP-TASK-006](#cap-task-006) | 指定员工委派子任务（同步委派核对） |  |  | project\_assignment · task\_delegate<br>source\_task · delegate\_task |
| [CAP-TASK-007](#cap-task-007) | 从来源对话或项目创建后台任务 |  | 消息 / 后台 | source\_task · create\_background\_task<br>project\_assignment · task\_create |
| [CAP-TASK-008](#cap-task-008) | 在原后台任务追加要求 |  |  | source\_task · followup\_background\_task<br>project\_assignment · task\_followup |
| [CAP-TASK-009](#cap-task-009) | 员工向来源对话回传阶段成果 |  |  | source\_task · report\_background\_progress |
| [CAP-TASK-010](#cap-task-010) | 外部助手实名登记阶段结果 |  |  | project\_assignment · task\_report |
| [CAP-TASK-011](#cap-task-011) | 查看阶段记录和署名 |  | 消息 / 打开收到阶段通知的来源对话 | project\_task · task\_progress\_list |
| [CAP-TASK-012](#cap-task-012) | 查询任务账本、执行过程和子任务 |  | 消息 / 后台 → 任务对话<br>消息 / 后台对话行 | source\_task · list\_tasks<br>project\_task · task\_list<br>project\_task · task\_get |
| [CAP-TASK-013](#cap-task-013) | 接收最终结果并核对是否送达 |  | 消息 / 原来源对话 → 查看处理结果 | project\_task · task\_get<br>system\_view · events\_read |
| [CAP-TASK-014](#cap-task-014) | 登记已有后台线程 |  |  | project\_task · task\_register |
| [CAP-TASK-015](#cap-task-015) | 按任务编号停止执行 |  |  | project\_task · task\_stop |
| [CAP-TASK-016](#cap-task-016) | 核对真实执行状态 |  |  | project\_task · task\_reconcile |
| [CAP-TASK-017](#cap-task-017) | 重试向原来源回传结果 |  |  | project\_task · task\_redeliver |
| [CAP-TASK-019](#cap-task-019) | 查看员工成长记录 |  | 员工对话详情 · 成长 / 成长面板 | employee · employee\_growth\_get |
| [CAP-TASK-020](#cap-task-020) | 添加规则或提议新规则 |  | 员工对话详情 · 成长 / 添加规则 → 保存规则 | employee · employee\_rule\_propose |
| [CAP-TASK-021](#cap-task-021) | 批准或拒绝成长提案 |  | 员工对话详情 · 成长 / 批准<br>员工对话详情 · 成长 / 拒绝 |  |
| [CAP-TASK-022](#cap-task-022) | 停用已批准的员工规则 |  | 员工对话详情 · 成长 / 停用 | approval · disable\_rule\_request |
| [CAP-TASK-023](#cap-task-023) | 确认员工执行修改 |  | 员工对话详情 / 修改权限 → 确认执行修改 | approval · employee\_confirm\_request |
| [CAP-TASK-024](#cap-task-024) | 删除员工规则 |  | 员工对话详情 · 成长 / 删除 | approval · employee\_rule\_remove\_request |
| [CAP-TASK-027](#cap-task-027) | 进入项目群聊 |  | 消息 / 群聊行 | room\_list |

## CAP-TASK-001

### 查看员工目录和岗位

业务操作

从目录筛选员工，按员工编号关联岗位、能力和主对话。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L55](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L55>)、[docs/project-management/items/FEAT-002/item.md](<../../../docs/project-management/items/FEAT-002/item.md>)、[docs/project-management/items/FEAT-017/item.md](<../../../docs/project-management/items/FEAT-017/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 消息 / 员工 · onFilterChange · GET /api/project-directory [ui-feishu/shared/features/project-directory/components/ConversationList.tsx#L48](<../../../ui-feishu/shared/features/project-directory/components/ConversationList.tsx#L48>)
- MCP employee · employee\_list · 按授权项目筛选，无 filter 参数 [windows/server/external-assistant/workspace-tools.mjs#L18](<../../../windows/server/external-assistant/workspace-tools.mjs#L18>)
- 业务 list · 员工注册信息和项目对话目录 [windows/server/project-directory/employee-project-directory.mjs#L75](<../../../windows/server/project-directory/employee-project-directory.mjs#L75>)
- 相关能力 [CAP-TASK-002](TASK.md#cap-task-002)、[CAP-TASK-003](TASK.md#cap-task-003)

## CAP-TASK-002

### 查看员工状态和当前进度

业务操作

读取主线程绑定、活动轮次、阶段与确认标记。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L56](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L56>)、[docs/project-management/items/FEAT-002/item.md](<../../../docs/project-management/items/FEAT-002/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 员工对话详情 / 员工能力面板 · useEmployeeCapability · GET /api/employee/status?employeeId=… [ui-feishu/shared/features/employee-capabilities/components/EmployeeCapabilityPanel.tsx#L7](<../../../ui-feishu/shared/features/employee-capabilities/components/EmployeeCapabilityPanel.tsx#L7>)
- MCP employee · employee\_status · employee [windows/server/external-assistant/workspace-tools.mjs#L21](<../../../windows/server/external-assistant/workspace-tools.mjs#L21>)
- 业务 getStatus · 员工绑定及执行状态 [windows/server/employees/employee-runtime-service.mjs#L254](<../../../windows/server/employees/employee-runtime-service.mjs#L254>)
- 相关能力 [CAP-TASK-003](TASK.md#cap-task-003)、[CAP-TASK-023](TASK.md#cap-task-023)

## CAP-TASK-003

### 打开或复用员工长期单聊

业务操作

已有绑定直接进入，首次打开建立主会话。经理入口携带项目上下文，不自动发送。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L57](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L57>)、[docs/project-management/items/FEAT-002/item.md](<../../../docs/project-management/items/FEAT-002/item.md>)、[docs/project-management/items/FEAT-017/item.md](<../../../docs/project-management/items/FEAT-017/item.md>)、[docs/project-management/items/FEAT-019/item.md](<../../../docs/project-management/items/FEAT-019/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 消息 / 员工 → 员工行 · onOpen(item) · 缺少绑定时 POST /api/agent-conversations/open [ui-feishu/shared/features/project-directory/components/ConversationRows.tsx#L112](<../../../ui-feishu/shared/features/project-directory/components/ConversationRows.tsx#L112>)
- 网页 项目管理概览 / 与项目经理讨论 · openProjectManager [ui-feishu/shared/features/project-management/ProjectManagementApp.tsx#L175](<../../../ui-feishu/shared/features/project-management/ProjectManagementApp.tsx#L175>)
- MCP employee · employee\_open · employee [windows/server/external-assistant/workspace-tools.mjs#L26](<../../../windows/server/external-assistant/workspace-tools.mjs#L26>)
- 业务 createAgentPublicationRoutes · agentId 对应的公共会话和线程，缺失时调用 employeeRuntime.open [windows/server/agent-sharing/routes.mjs#L4](<../../../windows/server/agent-sharing/routes.mjs#L4>)
- 相关能力 [CAP-TASK-001](TASK.md#cap-task-001)、[CAP-CONV-004](CONV.md#cap-conv-004)、[CAP-TASK-005](TASK.md#cap-task-005)、[CAP-CONV-002](CONV.md#cap-conv-002)

## CAP-TASK-005

### 设置员工渠道、模型和思考强度

业务操作

网页先选择后发送。工具有主线程时提交会话设置，无绑定时写员工设置。待应用选择与最后成功配置分开。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L59](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L59>)、[docs/project-management/items/FEAT-001/对话模型切换.md](<../../../docs/project-management/items/FEAT-001/%E5%AF%B9%E8%AF%9D%E6%A8%A1%E5%9E%8B%E5%88%87%E6%8D%A2.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 员工单聊 / 输入框 → 模型和思考强度 · onModelChange、onReasoningEffortChange · 发送时按需 POST /api/session/model 或 /api/session/reasoning-effort [ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L333](<../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L333>)
- MCP employee · employee\_model\_set · employee、modelProviderId、model、effort [windows/server/external-assistant/workspace-tools.mjs#L32](<../../../windows/server/external-assistant/workspace-tools.mjs#L32>)
- 业务 updateModelSettings · 员工配置、运行状态和待应用选择 [windows/server/employees/models.mjs#L37](<../../../windows/server/employees/models.mjs#L37>)
- 相关能力 [CAP-TASK-003](TASK.md#cap-task-003)、[CAP-CONV-007](CONV.md#cap-conv-007)

## CAP-TASK-006

### 指定员工委派子任务（同步委派核对）

业务操作

按父任务指定员工，或由来源助手直接交给其他在册员工。回执包含启动状态，结果另行回传。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L60](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L60>)、[docs/project-management/items/FEAT-002/员工派工与回传.md](<../../../docs/project-management/items/FEAT-002/%E5%91%98%E5%B7%A5%E6%B4%BE%E5%B7%A5%E4%B8%8E%E5%9B%9E%E4%BC%A0.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- MCP project\_assignment · task\_delegate · parent、employee、brief，可选 model、modelProviderId、effort [windows/server/external-assistant/task-commands.mjs#L82](<../../../windows/server/external-assistant/task-commands.mjs#L82>)
- MCP source\_task · delegate\_task · agentId、requestId、title、instructions，可选 reasoningEffort、modelProviderId、model、notifySource [windows/server/external-assistant/handoff-tools.mjs#L20](<../../../windows/server/external-assistant/handoff-tools.mjs#L20>)
- 业务 createAssistantTask · 项目、真实发起身份、请求键、父任务与执行配置 [windows/server/tasks/assistant-work.mjs#L40](<../../../windows/server/tasks/assistant-work.mjs#L40>)
- 业务 enqueue · 来源、执行员工、请求键与排队记录 [windows/server/tasks/task-kernel.mjs#L283](<../../../windows/server/tasks/task-kernel.mjs#L283>)
- 业务 taskStartupReceipt · 任务及实际启动事件 [windows/server/tasks/task-startup.mjs#L1](<../../../windows/server/tasks/task-startup.mjs#L1>)
- 相关能力 [CAP-TASK-007](TASK.md#cap-task-007)、[CAP-TASK-012](TASK.md#cap-task-012)、[CAP-TASK-013](TASK.md#cap-task-013)
- 差异 网页没有独立委派控件。两种调用均异步执行，清单所列同步等待最终结果的操作没有对应注册工具。

## CAP-TASK-007

### 从来源对话或项目创建后台任务

业务操作

来源助手按已授权的工作建单，按路由选择实际模型。仅 startup.confirmed 为真表示已启动。网页从后台列表打开执行对话。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L61](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L61>)、[docs/project-management/items/FEAT-002/员工派工与回传.md#handoff-06](<../../../docs/project-management/items/FEAT-002/%E5%91%98%E5%B7%A5%E6%B4%BE%E5%B7%A5%E4%B8%8E%E5%9B%9E%E4%BC%A0.md#handoff-06>)、[docs/project-management/items/FEAT-022/item.md#negus-default-task](<../../../docs/project-management/items/FEAT-022/item.md#negus-default-task>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 消息 / 后台 · onFilterChange [ui-feishu/shared/features/project-directory/components/ConversationList.tsx#L48](<../../../ui-feishu/shared/features/project-directory/components/ConversationList.tsx#L48>)
- MCP source\_task · create\_background\_task · requestId、title、instructions，可选 modelProviderId、model、reasoningEffort [windows/server/external-assistant/handoff-tools.mjs#L25](<../../../windows/server/external-assistant/handoff-tools.mjs#L25>)
- MCP project\_assignment · task\_create · brief，可选 employee、source、acceptance、modelProviderId、model、effort [windows/server/external-assistant/task-commands.mjs#L73](<../../../windows/server/external-assistant/task-commands.mjs#L73>)
- 业务 createAssistantTask · 项目、真实发起身份、请求键、父任务与执行配置 [windows/server/tasks/assistant-work.mjs#L40](<../../../windows/server/tasks/assistant-work.mjs#L40>)
- 业务 routeForTask · 渠道、模型路由和任务占用 [windows/server/tasks/model-policy.mjs#L238](<../../../windows/server/tasks/model-policy.mjs#L238>)
- 业务 enqueue · 来源、执行员工、请求键与排队记录 [windows/server/tasks/task-kernel.mjs#L283](<../../../windows/server/tasks/task-kernel.mjs#L283>)
- 业务 taskStartupReceipt · 任务及实际启动事件 [windows/server/tasks/task-startup.mjs#L1](<../../../windows/server/tasks/task-startup.mjs#L1>)
- 相关能力 [CAP-TASK-006](TASK.md#cap-task-006)、[CAP-TASK-008](TASK.md#cap-task-008)、[CAP-TASK-012](TASK.md#cap-task-012)、[CAP-TASK-013](TASK.md#cap-task-013)、[CAP-SYS-027](SYS.md#cap-sys-027)、[CAP-SYS-028](SYS.md#cap-sys-028)
- 差异 网页后台筛选只展示已有对话，没有直接建单控件。

## CAP-TASK-008

### 在原后台任务追加要求

业务操作

来源助手校验原任务和来源线程后追加。项目工具按父任务排队，默认沿用执行人与配置，有原线程时复用。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L62](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L62>)、[docs/project-management/items/FEAT-002/员工派工与回传.md](<../../../docs/project-management/items/FEAT-002/%E5%91%98%E5%B7%A5%E6%B4%BE%E5%B7%A5%E4%B8%8E%E5%9B%9E%E4%BC%A0.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- MCP source\_task · followup\_background\_task · taskId、requestId、instructions [windows/server/external-assistant/handoff-tools.mjs#L30](<../../../windows/server/external-assistant/handoff-tools.mjs#L30>)
- MCP project\_assignment · task\_followup · task、text，可选 modelProviderId、model、effort [windows/server/external-assistant/task-commands.mjs#L84](<../../../windows/server/external-assistant/task-commands.mjs#L84>)
- 业务 followupTask · 原来源、目标任务和提交状态 [windows/server/tasks/task-followup.mjs#L4](<../../../windows/server/tasks/task-followup.mjs#L4>)
- 业务 createAssistantTask · 项目、真实发起身份、请求键、父任务与执行配置 [windows/server/tasks/assistant-work.mjs#L40](<../../../windows/server/tasks/assistant-work.mjs#L40>)
- 业务 prepareAssistantTask · 父任务的 conversationId 和 runtime.threadId [windows/server/tasks/assistant-work.mjs#L18](<../../../windows/server/tasks/assistant-work.mjs#L18>)
- 相关能力 [CAP-TASK-007](TASK.md#cap-task-007)、[CAP-TASK-012](TASK.md#cap-task-012)
- 差异 网页没有按任务编号追加的控件。项目 task\_followup 建立关联子记录，与来源助手按原 taskId 追加的记录方式不同。

## CAP-TASK-009

### 员工向来源对话回传阶段成果

业务操作

执行员工提交可独立交付的阶段正文，校验运行状态与执行人后记录。缺少来源线程时只记录，普通对话后台监控另走 progress 通知。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L63](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L63>)、[docs/project-management/items/FEAT-002/员工派工与回传.md](<../../../docs/project-management/items/FEAT-002/%E5%91%98%E5%B7%A5%E6%B4%BE%E5%B7%A5%E4%B8%8E%E5%9B%9E%E4%BC%A0.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- MCP source\_task · report\_background\_progress · text，当前后台运行上下文 [windows/server/external-assistant/tools.mjs#L159](<../../../windows/server/external-assistant/tools.mjs#L159>)
- 业务 employeeProgress · 运行任务、员工署名和来源通知 [windows/server/tasks/task-tools.mjs#L35](<../../../windows/server/tasks/task-tools.mjs#L35>)
- 业务 recordProgress · 任务编号、阶段正文、署名和请求编号 [windows/server/tasks/task-kernel.mjs#L141](<../../../windows/server/tasks/task-kernel.mjs#L141>)
- 相关能力 [CAP-TASK-010](TASK.md#cap-task-010)、[CAP-TASK-011](TASK.md#cap-task-011)、[CAP-TASK-013](TASK.md#cap-task-013)
- 差异 网页没有以执行员工身份提交阶段成果的控件。

## CAP-TASK-010

### 外部助手实名登记阶段结果

业务操作

在本助手委托的任务上记录本人负责的内容，关联成果须属于当前项目。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L64](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L64>)、[docs/project-management/items/FEAT-002/员工派工与回传.md](<../../../docs/project-management/items/FEAT-002/%E5%91%98%E5%B7%A5%E6%B4%BE%E5%B7%A5%E4%B8%8E%E5%9B%9E%E4%BC%A0.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- MCP project\_assignment · task\_report · task、text、artifacts [windows/server/external-assistant/task-commands.mjs#L86](<../../../windows/server/external-assistant/task-commands.mjs#L86>)
- 业务 recordAssistantProgress · 外部助手身份、external 阶段与成果编号 [windows/server/tasks/assistant-work.mjs#L56](<../../../windows/server/tasks/assistant-work.mjs#L56>)
- 业务 recordProgress · 任务编号、阶段正文、署名和请求编号 [windows/server/tasks/task-kernel.mjs#L141](<../../../windows/server/tasks/task-kernel.mjs#L141>)
- 相关能力 [CAP-TASK-009](TASK.md#cap-task-009)、[CAP-TASK-011](TASK.md#cap-task-011)
- 差异 网页没有外部助手署名提交控件。此入口写阶段记录，未调用员工通知流程。

## CAP-TASK-011

### 查看阶段记录和署名

业务操作

来源对话可读已送达的通知。按任务编号分页查阶段、作者、时间和成果编号。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L63](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L63>)、[docs/project-management/items/FEAT-002/员工派工与回传.md](<../../../docs/project-management/items/FEAT-002/%E5%91%98%E5%B7%A5%E6%B4%BE%E5%B7%A5%E4%B8%8E%E5%9B%9E%E4%BC%A0.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 消息 / 打开收到阶段通知的来源对话 · onOpen(item) [ui-feishu/shared/features/project-directory/components/ConversationRows.tsx#L112](<../../../ui-feishu/shared/features/project-directory/components/ConversationRows.tsx#L112>)
- MCP project\_task · task\_progress\_list · task、cursor、limit [windows/server/external-assistant/task-commands.mjs#L100](<../../../windows/server/external-assistant/task-commands.mjs#L100>)
- 业务 registerTaskCommands · resolveTask 返回的 task.progress 分页切片 [windows/server/external-assistant/task-commands.mjs#L9](<../../../windows/server/external-assistant/task-commands.mjs#L9>)
- 相关能力 [CAP-TASK-009](TASK.md#cap-task-009)、[CAP-TASK-010](TASK.md#cap-task-010)、[CAP-TASK-012](TASK.md#cap-task-012)
- 差异 网页未提供与 task\_progress\_list 对应的完整阶段记录列表。

## CAP-TASK-012

### 查询任务账本、执行过程和子任务

业务操作

按来源查派工，或按项目筛选并按编号查看执行状态、父子关系、结果及投递状态。实时进度需匹配执行轮次。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L86](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L86>)、[docs/project-management/items/FEAT-002/员工派工与回传.md](<../../../docs/project-management/items/FEAT-002/%E5%91%98%E5%B7%A5%E6%B4%BE%E5%B7%A5%E4%B8%8E%E5%9B%9E%E4%BC%A0.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 消息 / 后台 → 任务对话 · onFilterChange [ui-feishu/shared/features/project-directory/components/ConversationList.tsx#L48](<../../../ui-feishu/shared/features/project-directory/components/ConversationList.tsx#L48>)
- 网页 消息 / 后台对话行 · onOpen(item) [ui-feishu/shared/features/project-directory/components/ConversationRows.tsx#L112](<../../../ui-feishu/shared/features/project-directory/components/ConversationRows.tsx#L112>)
- MCP source\_task · list\_tasks · 仅当前来源对话 [windows/server/external-assistant/handoff-tools.mjs#L39](<../../../windows/server/external-assistant/handoff-tools.mjs#L39>)
- MCP project\_task · task\_list · thread、room、message、task、cursor、limit [windows/server/external-assistant/task-queries.mjs#L50](<../../../windows/server/external-assistant/task-queries.mjs#L50>)
- MCP project\_task · task\_get · task [windows/server/external-assistant/task-queries.mjs#L67](<../../../windows/server/external-assistant/task-queries.mjs#L67>)
- 业务 tasksWithDelivery · 任务账本和按任务关联的投递记录 [windows/server/tasks/task-routes.mjs#L3](<../../../windows/server/tasks/task-routes.mjs#L3>)
- 业务 taskRows · 授权项目下任务与执行线程 [windows/server/external-assistant/task-queries.mjs#L11](<../../../windows/server/external-assistant/task-queries.mjs#L11>)
- 相关能力 [CAP-TASK-011](TASK.md#cap-task-011)、[CAP-TASK-013](TASK.md#cap-task-013)、[CAP-TASK-014](TASK.md#cap-task-014)、[CAP-TASK-015](TASK.md#cap-task-015)、[CAP-TASK-016](TASK.md#cap-task-016)、[CAP-TASK-017](TASK.md#cap-task-017)、[CAP-SYS-008](SYS.md#cap-sys-008)
- 差异 网页后台列表按对话展示，未接入 GET /api/tasks 的完整账本。

## CAP-TASK-013

### 接收最终结果并核对是否送达

业务操作

终态与投递分开读取。外部任务先登记项目事件，有来源线程时再投递到原处。无来源线程仅返回事件回执。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L86](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L86>)、[docs/project-management/items/FEAT-002/员工派工与回传.md#handoff-06](<../../../docs/project-management/items/FEAT-002/%E5%91%98%E5%B7%A5%E6%B4%BE%E5%B7%A5%E4%B8%8E%E5%9B%9E%E4%BC%A0.md#handoff-06>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 消息 / 原来源对话 → 查看处理结果 · onOpen(item) [ui-feishu/shared/features/project-directory/components/ConversationRows.tsx#L112](<../../../ui-feishu/shared/features/project-directory/components/ConversationRows.tsx#L112>)
- MCP project\_task · task\_get · task [windows/server/external-assistant/task-queries.mjs#L67](<../../../windows/server/external-assistant/task-queries.mjs#L67>)
- MCP system\_view · events\_read · after、limit，按项目查看 task\_result 事件 [windows/server/external-assistant/system-tools.mjs#L79](<../../../windows/server/external-assistant/system-tools.mjs#L79>)
- 业务 createResultDelivery · 原来源、结果和投递回执 [windows/server/tasks/task-delivery.mjs#L8](<../../../windows/server/tasks/task-delivery.mjs#L8>)
- 业务 deliverAssistantResult · 项目事件及任务编号去重 [windows/server/tasks/assistant-work.mjs#L61](<../../../windows/server/tasks/assistant-work.mjs#L61>)
- 业务 tasksWithDelivery · 任务账本和按任务关联的投递记录 [windows/server/tasks/task-routes.mjs#L3](<../../../windows/server/tasks/task-routes.mjs#L3>)
- 相关能力 [CAP-TASK-007](TASK.md#cap-task-007)、[CAP-TASK-012](TASK.md#cap-task-012)、[CAP-TASK-017](TASK.md#cap-task-017)
- 差异 网页原对话可查看已送达内容，没有独立的投递回执查询控件。

## CAP-TASK-014

### 登记已有后台线程

业务操作 · 仅匹配已有后台委派记录，禁止认领真人线程。

先按项目账本核对后台委派、线程和渠道，再补登记会话归属。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L87](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L87>)、[docs/project-management/items/FEAT-002/员工派工与回传.md](<../../../docs/project-management/items/FEAT-002/%E5%91%98%E5%B7%A5%E6%B4%BE%E5%B7%A5%E4%B8%8E%E5%9B%9E%E4%BC%A0.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- MCP project\_task · task\_register · thread、providerRef、expectedProviderId [windows/server/external-assistant/task-commands.mjs#L108](<../../../windows/server/external-assistant/task-commands.mjs#L108>)
- 业务 registerExistingBackground · 已有线程、当前渠道和预期原渠道 [windows/server/conversations/provider-conversation-store.mjs#L229](<../../../windows/server/conversations/provider-conversation-store.mjs#L229>)
- 相关能力 [CAP-TASK-012](TASK.md#cap-task-012)
- 差异 POST /api/tasks/register-existing 已实现，当前网页没有登记控件。

## CAP-TASK-015

### 按任务编号停止执行

业务操作

cancelTask 请求取消，按 task\_get 读回终态。取消请求与执行结束分开。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L89](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L89>)、[docs/project-management/items/FEAT-002/员工派工与回传.md](<../../../docs/project-management/items/FEAT-002/%E5%91%98%E5%B7%A5%E6%B4%BE%E5%B7%A5%E4%B8%8E%E5%9B%9E%E4%BC%A0.md>)、[docs/project-management/对外助手接口-功能清单.md#L90](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L90>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- MCP project\_task · task\_stop · task [windows/server/external-assistant/task-commands.mjs#L132](<../../../windows/server/external-assistant/task-commands.mjs#L132>)
- 业务 runTaskAction · 任务服务、任务编号和动作 stop [windows/server/tasks/task-routes.mjs#L16](<../../../windows/server/tasks/task-routes.mjs#L16>)
- 相关能力 [CAP-TASK-012](TASK.md#cap-task-012)、[CAP-CONV-005](CONV.md#cap-conv-005)
- 差异 POST /api/tasks/action 已支持 stop，网页缺少对应账本控件。对话停止按钮走会话中断接口。

## CAP-TASK-016

### 核对真实执行状态

业务操作

reconcileTask 按已登记的执行信息校准状态，重新读取同一任务。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L88](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L88>)、[docs/project-management/items/FEAT-002/员工派工与回传.md](<../../../docs/project-management/items/FEAT-002/%E5%91%98%E5%B7%A5%E6%B4%BE%E5%B7%A5%E4%B8%8E%E5%9B%9E%E4%BC%A0.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- MCP project\_task · task\_reconcile · task [windows/server/external-assistant/task-commands.mjs#L118](<../../../windows/server/external-assistant/task-commands.mjs#L118>)
- 业务 runTaskAction · 任务服务、任务编号和动作 reconcile [windows/server/tasks/task-routes.mjs#L16](<../../../windows/server/tasks/task-routes.mjs#L16>)
- 相关能力 [CAP-TASK-012](TASK.md#cap-task-012)、[CAP-TASK-015](TASK.md#cap-task-015)
- 差异 POST /api/tasks/action 已支持 reconcile，网页缺少对应账本控件。

## CAP-TASK-017

### 重试向原来源回传结果

业务操作

retryDelivery 按 result:任务编号 重投，读取投递状态和次数，不重跑执行。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L91](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L91>)、[docs/project-management/items/FEAT-002/员工派工与回传.md](<../../../docs/project-management/items/FEAT-002/%E5%91%98%E5%B7%A5%E6%B4%BE%E5%B7%A5%E4%B8%8E%E5%9B%9E%E4%BC%A0.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- MCP project\_task · task\_redeliver · task [windows/server/external-assistant/task-commands.mjs#L124](<../../../windows/server/external-assistant/task-commands.mjs#L124>)
- 业务 runTaskAction · 任务服务、任务编号和动作 retry-delivery [windows/server/tasks/task-routes.mjs#L16](<../../../windows/server/tasks/task-routes.mjs#L16>)
- 相关能力 [CAP-TASK-012](TASK.md#cap-task-012)、[CAP-TASK-013](TASK.md#cap-task-013)
- 差异 POST /api/tasks/action 已支持 retry-delivery，网页缺少对应账本控件。

## CAP-TASK-019

### 查看员工成长记录

业务操作

读取事实、规则、技能和提案，面板展示最近三条事实。保留管理记录不代表每轮自动加载。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L65](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L65>)、[docs/project-management/items/FEAT-002/item.md#L1548](<../../../docs/project-management/items/FEAT-002/item.md#L1548>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 员工对话详情 · 成长 / 成长面板 · useEmployeeGrowth · GET /api/employee-growth [ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.tsx#L35](<../../../ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.tsx#L35>)
- MCP employee · employee\_growth\_get · employee [windows/server/external-assistant/workspace-tools.mjs#L43](<../../../windows/server/external-assistant/workspace-tools.mjs#L43>)
- 业务 get · 按员工编号读取成长存储 [windows/server/employee-growth/employee-growth-service.mjs#L66](<../../../windows/server/employee-growth/employee-growth-service.mjs#L66>)
- 相关能力 [CAP-TASK-020](TASK.md#cap-task-020)、[CAP-TASK-021](TASK.md#cap-task-021)、[CAP-TASK-022](TASK.md#cap-task-022)、[CAP-TASK-024](TASK.md#cap-task-024)

## CAP-TASK-020

### 添加规则或提议新规则

业务操作 · 助手提交候选，本人保存或批准后生效。

本人保存时创建并批准规则。助手提交实名候选，等待本人在成长面板决定。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L66](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L66>)、[docs/project-management/items/FEAT-002/item.md](<../../../docs/project-management/items/FEAT-002/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 员工对话详情 · 成长 / 添加规则 → 保存规则 · growth.add · POST /api/employee-growth/add-rule [ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.tsx#L40](<../../../ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.tsx#L40>)
- MCP employee · employee\_rule\_propose · employee、text [windows/server/external-assistant/workspace-tools.mjs#L47](<../../../windows/server/external-assistant/workspace-tools.mjs#L47>)
- 业务 proposeRule · 规则正文、请求编号和提议来源 [windows/server/employee-growth/employee-growth-service.mjs#L130](<../../../windows/server/employee-growth/employee-growth-service.mjs#L130>)
- 业务 addRule · 本人手工添加的规则 [windows/server/employee-growth/employee-growth-service.mjs#L138](<../../../windows/server/employee-growth/employee-growth-service.mjs#L138>)
- 相关能力 [CAP-TASK-019](TASK.md#cap-task-019)、[CAP-TASK-021](TASK.md#cap-task-021)

## CAP-TASK-021

### 批准或拒绝成长提案

业务操作 · 仅本人决定。

按员工和提案编号提交决定，重新查看审批及写入状态。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L68](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L68>)、[docs/project-management/items/FEAT-002/item.md](<../../../docs/project-management/items/FEAT-002/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 员工对话详情 · 成长 / 批准 · onApprove · POST /api/employee-growth/approve [ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.tsx#L20](<../../../ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.tsx#L20>)
- 网页 员工对话详情 · 成长 / 拒绝 · onReject · POST /api/employee-growth/reject [ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.tsx#L21](<../../../ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.tsx#L21>)
- 业务 decide · 提案状态、决定与请求编号 [windows/server/employee-growth/employee-growth-service.mjs#L97](<../../../windows/server/employee-growth/employee-growth-service.mjs#L97>)
- 相关能力 [CAP-TASK-019](TASK.md#cap-task-019)、[CAP-TASK-020](TASK.md#cap-task-020)
- 差异 决定仅在本人界面提供。employee\_growth\_get 可查提案，注册表没有代批工具。

## CAP-TASK-022

### 停用已批准的员工规则

业务操作 · 助手只提交申请，本人决定。

本人停用后规则状态为 disabled。助手以规则编号申请停用，批准时复核原版本。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L66](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L66>)、[docs/project-management/items/FEAT-002/item.md#L717](<../../../docs/project-management/items/FEAT-002/item.md#L717>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 员工对话详情 · 成长 / 停用 · onDisable · POST /api/employee-growth/disable-rule [ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.tsx#L25](<../../../ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.tsx#L25>)
- MCP approval · disable\_rule\_request · employee、rule、reason [windows/server/external-assistant/approval-tools.mjs#L138](<../../../windows/server/external-assistant/approval-tools.mjs#L138>)
- 业务 executeApproved · 批准后复核员工、目标和版本 [windows/server/external-assistant/approval-tools.mjs#L50](<../../../windows/server/external-assistant/approval-tools.mjs#L50>)
- 业务 changeRule · 规则提案编号、请求编号与目标状态 [windows/server/employee-growth/employee-growth-service.mjs#L142](<../../../windows/server/employee-growth/employee-growth-service.mjs#L142>)
- 相关能力 [CAP-TASK-019](TASK.md#cap-task-019)、[CAP-TASK-024](TASK.md#cap-task-024)、[CAP-SYS-015](SYS.md#cap-sys-015)、[CAP-SYS-017](SYS.md#cap-sys-017)

## CAP-TASK-023

### 确认员工执行修改

业务操作 · 助手只提交申请，本人决定。

未确认时显示按钮，执行中禁用。助手针对已有员工主线程提出确认申请。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L68](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L68>)、[docs/project-management/items/FEAT-002/item.md](<../../../docs/project-management/items/FEAT-002/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 员工对话详情 / 修改权限 → 确认执行修改 · capability.confirmModification · POST /api/employee/confirm [ui-feishu/shared/features/employee-capabilities/components/EmployeeCapabilityPanel.tsx#L50](<../../../ui-feishu/shared/features/employee-capabilities/components/EmployeeCapabilityPanel.tsx#L50>)
- MCP approval · employee\_confirm\_request · employee、reason [windows/server/external-assistant/approval-tools.mjs#L123](<../../../windows/server/external-assistant/approval-tools.mjs#L123>)
- 业务 executeApproved · 批准后复核员工、目标和版本 [windows/server/external-assistant/approval-tools.mjs#L50](<../../../windows/server/external-assistant/approval-tools.mjs#L50>)
- 业务 confirmModification · 主线程和 modificationConfirmed 标记 [windows/server/employees/employee-runtime-service.mjs#L241](<../../../windows/server/employees/employee-runtime-service.mjs#L241>)
- 相关能力 [CAP-TASK-002](TASK.md#cap-task-002)、[CAP-SYS-015](SYS.md#cap-sys-015)、[CAP-SYS-017](SYS.md#cap-sys-017)
- 差异 面板显示“只读／可执行”，运行服务只更新兼容标记，执行策略不随标记切换。

## CAP-TASK-024

### 删除员工规则

业务操作 · 助手只提交申请，本人决定。

本人删除后记录标为 deleted。助手提出移除申请，批准时核对规则摘要。

- 需求 [docs/project-management/对外助手接口-功能清单.md#L67](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L67>)、[docs/project-management/items/FEAT-002/item.md](<../../../docs/project-management/items/FEAT-002/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 员工对话详情 · 成长 / 删除 · onDelete · POST /api/employee-growth/delete-rule [ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.tsx#L26](<../../../ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.tsx#L26>)
- MCP approval · employee\_rule\_remove\_request · employee、rule、reason [windows/server/external-assistant/approval-tools.mjs#L138](<../../../windows/server/external-assistant/approval-tools.mjs#L138>)
- 业务 executeApproved · 批准后复核员工、目标和版本 [windows/server/external-assistant/approval-tools.mjs#L50](<../../../windows/server/external-assistant/approval-tools.mjs#L50>)
- 业务 changeRule · 规则提案编号、请求编号与目标状态 [windows/server/employee-growth/employee-growth-service.mjs#L142](<../../../windows/server/employee-growth/employee-growth-service.mjs#L142>)
- 相关能力 [CAP-TASK-019](TASK.md#cap-task-019)、[CAP-TASK-022](TASK.md#cap-task-022)、[CAP-SYS-015](SYS.md#cap-sys-015)、[CAP-SYS-017](SYS.md#cap-sys-017)

## CAP-TASK-027

### 进入项目群聊

业务操作

从消息列表按群编号进入群聊。本阶段仅记录入口，群内操作未展开。

- 需求 [docs/project-management/items/FEAT-002/item.md](<../../../docs/project-management/items/FEAT-002/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)
- 网页 消息 / 群聊行 · onOpen(item) · GET /api/group/rooms、GET /api/group/snapshot [ui-feishu/shared/features/project-directory/components/ConversationRows.tsx#L112](<../../../ui-feishu/shared/features/project-directory/components/ConversationRows.tsx#L112>)
- MCP room\_list · room 可选 [windows/server/external-assistant/room-tools.mjs#L36](<../../../windows/server/external-assistant/room-tools.mjs#L36>)
- 业务 createGroupRoutes · 群目录和选中群快照 [windows/server/group-chat/routes.mjs#L12](<../../../windows/server/group-chat/routes.mjs#L12>)
- 相关能力 [CAP-TASK-001](TASK.md#cap-task-001)
