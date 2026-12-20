# 项目与资料（PROJ）

由 validate.mjs 生成，请修改 [领域目录](../catalog/PROJ.json)。

| 编号 | 操作 | 别名 | 网页入口 | MCP |
| --- | --- | --- | --- | --- |
| [CAP-PROJ-001](#cap-proj-001) | 查看项目目录并展开已有对话 |  | 消息 / 项目<br>消息 → 项目 / 项目行 → 展开或点击对话 | project\_list<br>conv\_session · conversation\_list |
| [CAP-PROJ-002](#cap-proj-002) | 切换项目管理和进度的查看范围 |  | 设置 → 项目管理或项目进度 / 选择项目 |  |
| [CAP-PROJ-003](#cap-proj-003) | 置顶或取消置顶项目，核对会话置顶 |  |  | project\_pin<br>project\_read · project\_get |
| [CAP-PROJ-004](#cap-proj-004) | 查看项目身份、目标和阶段 |  | 设置 → 项目管理 / 项目概览 | project\_read · project\_get<br>project\_read · project\_memory\_get |
| [CAP-PROJ-006](#cap-proj-006) | 与项目经理讨论 |  | 设置 → 项目管理 / 与项目经理讨论 | project\_read · project\_memory\_get<br>employee · employee\_open |
| [CAP-PROJ-007](#cap-proj-007) | 查项目记忆、产品决策与公共群历史 |  | 设置 → 项目管理 / 项目记忆 → 最近更新或产品决策<br>设置 → 项目管理 / 完整群聊历史 → 读取完整历史 | project\_read · project\_memory\_get<br>room\_messages |
| [CAP-PROJ-008](#cap-proj-008) | 查看项目进度、计划和进度日志 |  | 设置 → 项目进度 / 当前计划、进行中、更新日志或分类条目 | project\_read · project\_progress |
| [CAP-PROJ-009](#cap-proj-009) | 查看今日项目状态与最近会话 |  | 设置 → 设备与更新 / 项目状态 → 展开会话 → 定位到这条指令 | project\_read · project\_status |
| [CAP-PROJ-010](#cap-proj-010) | 按日历日期追溯项目活动 |  |  | project\_read · project\_activity<br>project\_read · project\_status |
| [CAP-PROJ-011](#cap-proj-011) | 浏览和刷新项目管理目录 |  | 设置 → 项目管理 / 重新读取项目管理文件、分类展开 | project\_read · project\_entries |
| [CAP-PROJ-012](#cap-proj-012) | 查看管理条目原话、更新和证据 |  | 设置 → 项目管理 / 计划、分类、最近更新或关联条目 | project\_read · project\_entry\_get |
| [CAP-PROJ-013](#cap-proj-013) | 生成项目页面预览草稿 |  | 设置 → 项目管理 / 填写需求和位置 → 生成预览草稿 | project\_draft\_create |
| [CAP-PROJ-014](#cap-proj-014) | 查看页面草稿列表与内容 |  | 设置 → 项目管理 / 草稿数量 → 页面草稿卡片 | project\_read · project\_drafts |
| [CAP-PROJ-016](#cap-proj-016) | 读取指定公开网页作为项目资料 |  | Dot → 持续事项 / 添加文件或公开网页 → 公开网页<br>Dot → 持续事项 / 进展、成果和依据 | public\_source\_read<br>dot\_ongoing\_create |

## CAP-PROJ-001

### 查看项目目录并展开已有对话

业务操作

展开项目查看子对话。点击已有对话进入原线程，项目行缺少总群聊时提示展开查看。普通会话按工作目录归入对应业务项目。员工行按员工身份打开主对话，员工直属单聊和参与群聊的长期线程归员工自己的项目，不列入工作项目的普通会话列表。项目群聊归工作项目。

- 需求 [docs/project-management/items/FEAT-017/item.md](<../../../docs/project-management/items/FEAT-017/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)、[docs/project-management/对外助手接口-功能清单.md#L76](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L76>)
- 网页 消息 / 项目 · onFilterChange · GET /api/project-directory [ui-feishu/shared/features/project-directory/components/ConversationList.tsx](<../../../ui-feishu/shared/features/project-directory/components/ConversationList.tsx>)
- 网页 消息 → 项目 / 项目行 → 展开或点击对话 · onOpen · GET /api/project-directory [ui-feishu/shared/features/project-directory/components/ConversationRows.tsx](<../../../ui-feishu/shared/features/project-directory/components/ConversationRows.tsx>)
- MCP project\_list · 无需参数 [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- MCP conv\_session · conversation\_list · project，可选 filter、archive、cursor、limit [windows/server/external-assistant/conversation-tools.mjs](<../../../windows/server/external-assistant/conversation-tools.mjs>)
- 业务 createEmployeeProjectDirectory · 员工绑定、项目身份与按工作目录归类的会话 [windows/server/project-directory/employee-project-directory.mjs](<../../../windows/server/project-directory/employee-project-directory.mjs>)
- 业务 projectsFor · 按调用者授权筛选目录和任务会话 [windows/server/external-assistant/project-data.mjs](<../../../windows/server/external-assistant/project-data.mjs>)
- 业务 open · 项目行的 roomId、threadId 或员工身份 [ui-feishu/src/FeishuApp.tsx#L196](<../../../ui-feishu/src/FeishuApp.tsx#L196>)
- 相关能力 [CAP-PROJ-002](PROJ.md#cap-proj-002)、[CAP-PROJ-003](PROJ.md#cap-proj-003)、[CAP-PROJ-004](PROJ.md#cap-proj-004)、[CAP-TASK-001](TASK.md#cap-task-001)、[CAP-TASK-003](TASK.md#cap-task-003)、[CAP-CONV-001](CONV.md#cap-conv-001)
- 差异 project\_list 仅返回 projectId、name、kind，未注册清单中的 filter。

## CAP-PROJ-002

### 切换项目管理和进度的查看范围

纯展示

优先读取链接中的 settingsProject。更换选项后按新编号重新加载当前面板，保留原对话。

- 需求 [docs/project-management/items/FEAT-017/item.md](<../../../docs/project-management/items/FEAT-017/item.md>)、[docs/project-management/items/PM-001/item.md](<../../../docs/project-management/items/PM-001/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)、[docs/project-management/对外助手接口-功能清单.md#L76](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L76>)
- 网页 设置 → 项目管理或项目进度 / 选择项目 · 目录有多个项目 · onChange → setSelection · GET /api/project-management 或 /api/project-progress，传 projectId [ui-feishu/shared/features/settings/SettingsPage.tsx](<../../../ui-feishu/shared/features/settings/SettingsPage.tsx>)
- 业务 requestProject · URL 中的 projectId 与目录记录，省略时使用默认项目 [windows/server/project-entries/scope.mjs](<../../../windows/server/project-entries/scope.mjs>)
- 业务 projectFiles · 按目录记录解析项目名称和根目录 [windows/server/project-entries/scope.mjs](<../../../windows/server/project-entries/scope.mjs>)
- 相关能力 [CAP-PROJ-001](PROJ.md#cap-proj-001)、[CAP-PROJ-008](PROJ.md#cap-proj-008)、[CAP-PROJ-011](PROJ.md#cap-proj-011)

## CAP-PROJ-003

### 置顶或取消置顶项目，核对会话置顶

业务操作 · 指定线程须属于授权项目，群须属于该项目。员工主线程与员工入口共用置顶键。

project\_pin 调用 POST /api/project-directory/pin 写入置顶时间，取消时置零。传 thread 可指定会话，传 room 可指定群，两者互斥。project\_get 读回置顶顺序。会话行操作见 CAP-CONV-001。

- 需求 [docs/project-management/items/FEAT-017/item.md](<../../../docs/project-management/items/FEAT-017/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)、[docs/project-management/对外助手接口-功能清单.md#L78](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L78>)
- MCP project\_pin · project、requestId、pinned，不传 thread 和 room [windows/server/external-assistant/workspace-tools.mjs](<../../../windows/server/external-assistant/workspace-tools.mjs>)
- MCP project\_read · project\_get · project [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- 业务 createEmployeeProjectDirectoryRoutes · 普通项目使用 project:目录编号，员工主入口使用 employee:员工编号，其他会话使用线程编号，群使用 group:群编号。 · runtime/conversation-pins.json [windows/server/project-directory/routes.mjs](<../../../windows/server/project-directory/routes.mjs>)
- 业务 readPins · 当前置顶时间表 [windows/server/project-directory/routes.mjs](<../../../windows/server/project-directory/routes.mjs>)
- 相关能力 [CAP-PROJ-001](PROJ.md#cap-proj-001)、[CAP-PROJ-004](PROJ.md#cap-proj-004)、[CAP-CONV-001](CONV.md#cap-conv-001)
- 差异 ConversationList 只在“全部”和“后台”传入 onTogglePin，ConversationRows 对可展开项目行隐藏操作菜单。网页没有独立项目置顶按钮。
- 差异 useConversationRoster 对项目行按最近活动排序，未按 project\_pin 保存的时间排序。

## CAP-PROJ-004

### 查看项目身份、目标和阶段

业务操作

项目管理展示标题、目标、阶段和健康状态。助手按项目编号读取身份和置顶对象，再从项目记忆读取管理信息。

- 需求 [docs/project-management/items/FEAT-017/item.md](<../../../docs/project-management/items/FEAT-017/item.md>)、[docs/project-management/items/PM-001/item.md](<../../../docs/project-management/items/PM-001/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)、[docs/project-management/对外助手接口-功能清单.md#L77](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L77>)
- 网页 设置 → 项目管理 / 项目概览 · load · GET /api/project-management?projectId=… [ui-feishu/shared/features/project-management/ProjectManagementApp.tsx](<../../../ui-feishu/shared/features/project-management/ProjectManagementApp.tsx>)
- MCP project\_read · project\_get · project [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- MCP project\_read · project\_memory\_get · project [windows/server/external-assistant/project-tools.mjs](<../../../windows/server/external-assistant/project-tools.mjs>)
- 业务 createEmployeeProjectDirectory · 员工绑定、项目身份与按工作目录归类的会话 [windows/server/project-directory/employee-project-directory.mjs](<../../../windows/server/project-directory/employee-project-directory.mjs>)
- 业务 readPins · 置顶对象时间表 [windows/server/project-directory/routes.mjs](<../../../windows/server/project-directory/routes.mjs>)
- 业务 readProjectManagement · 所选项目 docs/project-management 下的 PROJECT.md、INDEX.md、条目和更新 [windows/server/project-management/store.mjs](<../../../windows/server/project-management/store.mjs>)
- 相关能力 [CAP-PROJ-001](PROJ.md#cap-proj-001)、[CAP-PROJ-003](PROJ.md#cap-proj-003)、[CAP-PROJ-007](PROJ.md#cap-proj-007)
- 差异 project\_get 仅提供 projectId、name、kind 和 pins，未返回运行模式或独立归属字段。

## CAP-PROJ-006

### 与项目经理讨论

业务操作

网页打开经理主对话并携带项目编号、标题、阶段和目标，等待用户发送。

- 需求 [docs/project-management/items/FEAT-019/item.md](<../../../docs/project-management/items/FEAT-019/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)、[docs/project-management/对外助手接口-功能清单.md#L79](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L79>)
- 网页 设置 → 项目管理 / 与项目经理讨论 · openProjectManager · POST /api/agent-conversations/open [ui-feishu/shared/features/project-management/ProjectManagementApp.tsx](<../../../ui-feishu/shared/features/project-management/ProjectManagementApp.tsx>)
- MCP project\_read · project\_memory\_get · project [windows/server/external-assistant/project-tools.mjs](<../../../windows/server/external-assistant/project-tools.mjs>)
- MCP employee · employee\_open · managerRef.projectId 作为 project，employee=manager，另传 requestId [windows/server/external-assistant/workspace-tools.mjs](<../../../windows/server/external-assistant/workspace-tools.mjs>)
- 业务 readProjectManagement · 所选项目 docs/project-management 下的 PROJECT.md、INDEX.md、条目和更新 [windows/server/project-management/store.mjs](<../../../windows/server/project-management/store.mjs>)
- 业务 createAgentPublicationRoutes · 经理主线程绑定 [windows/server/agent-sharing/routes.mjs](<../../../windows/server/agent-sharing/routes.mjs>)
- 相关能力 [CAP-TASK-001](TASK.md#cap-task-001)、[CAP-TASK-003](TASK.md#cap-task-003)、[CAP-PROJ-007](PROJ.md#cap-proj-007)
- 差异 project\_memory\_get 仅从授权目录查找 managerRef。employee\_open 打开主对话时没有网页导航的 projectContext 参数。

## CAP-PROJ-007

### 查项目记忆、产品决策与公共群历史

业务操作

从更新和决策进入原条目。群历史按每页 100 条向前读取，按时间展示，最多读取 1000 页。面板说明助手默认接收的上下文边界。

- 需求 [docs/project-management/items/FEAT-021/item.md](<../../../docs/project-management/items/FEAT-021/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)、[docs/project-management/对外助手接口-功能清单.md#L79](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L79>)
- 网页 设置 → 项目管理 / 项目记忆 → 最近更新或产品决策 · onOpenEntry · GET /api/project-management/entries/:entry?projectId=… [ui-feishu/shared/features/project-management/components/ProjectMemoryPanel.tsx](<../../../ui-feishu/shared/features/project-management/components/ProjectMemoryPanel.tsx>)
- 网页 设置 → 项目管理 / 完整群聊历史 → 读取完整历史 · 当前项目存在未归档群 · openHistory · GET /api/group/messages [ui-feishu/shared/features/project-management/components/ProjectMemoryPanel.tsx](<../../../ui-feishu/shared/features/project-management/components/ProjectMemoryPanel.tsx>)
- MCP project\_read · project\_memory\_get · project [windows/server/external-assistant/project-tools.mjs](<../../../windows/server/external-assistant/project-tools.mjs>)
- MCP room\_messages · project、room，按 next 续传 cursor，limit 最大 100 [windows/server/external-assistant/room-tools.mjs](<../../../windows/server/external-assistant/room-tools.mjs>)
- 业务 readProjectManagement · 所选项目 docs/project-management 下的 PROJECT.md、INDEX.md、条目和更新 [windows/server/project-management/store.mjs](<../../../windows/server/project-management/store.mjs>)
- 业务 getMessagePage · 群消息序列与分页游标 [windows/server/group-chat/group-room-store.mjs](<../../../windows/server/group-chat/group-room-store.mjs>)
- 相关能力 [CAP-PROJ-006](PROJ.md#cap-proj-006)、[CAP-PROJ-011](PROJ.md#cap-proj-011)、[CAP-PROJ-012](PROJ.md#cap-proj-012)
- 差异 网页只选首个未归档群并展示前四条产品决策。工具返回项目群引用与决策集合，没有 section 参数。

## CAP-PROJ-008

### 查看项目进度、计划和进度日志

业务操作

在已加载的进度记录中选取条目，详情同步到地址栏 item 参数。

- 需求 [docs/project-management/items/PM-001/item.md](<../../../docs/project-management/items/PM-001/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)、[docs/project-management/对外助手接口-功能清单.md#L80](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L80>)
- 网页 设置 → 项目进度 / 当前计划、进行中、更新日志或分类条目 · openEntry · GET /api/project-progress?projectId=… [ui-feishu/shared/features/project-progress/ProjectProgressApp.tsx](<../../../ui-feishu/shared/features/project-progress/ProjectProgressApp.tsx>)
- MCP project\_read · project\_progress · 原动作=list，project，省略 entry 读取目录和日志；原动作=detail，project、entry，按编号取详情 [windows/server/external-assistant/project-tools.mjs](<../../../windows/server/external-assistant/project-tools.mjs>)
- 业务 projectFiles · 按目录记录解析项目名称和根目录 [windows/server/project-entries/scope.mjs](<../../../windows/server/project-entries/scope.mjs>)
- 业务 readProjectProgress · docs/negus-knowledge/features/FEATURE\_STATUS\_INDEX.md 与功能档案 [windows/server/project-progress/store.mjs](<../../../windows/server/project-progress/store.mjs>)
- 相关能力 [CAP-PROJ-002](PROJ.md#cap-proj-002)、[CAP-PROJ-009](PROJ.md#cap-proj-009)、[CAP-PROJ-011](PROJ.md#cap-proj-011)

## CAP-PROJ-009

### 查看今日项目状态与最近会话

业务操作

查看今日进展和近期会话，展开事件后可定位原指令。设备面板沿用系统项目。

- 需求 [docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)、[docs/project-management/对外助手接口-功能清单.md#L81](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L81>)
- 网页 设置 → 设备与更新 / 项目状态 → 展开会话 → 定位到这条指令 · setOpen、toggleExpanded、locateMessage · GET /api/project-status?projectId=… 或 projectRoot=… [ui-feishu/shared/features/project-status/ProjectStatusControl.tsx](<../../../ui-feishu/shared/features/project-status/ProjectStatusControl.tsx>)
- MCP project\_read · project\_status · project，可选 offset（分钟） [windows/server/external-assistant/project-tools.mjs](<../../../windows/server/external-assistant/project-tools.mjs>)
- 业务 get · createProjectStatusService 维护的项目状态和会话摘要 [windows/server/project-status/project-status-service.mjs](<../../../windows/server/project-status/project-status-service.mjs>)
- 业务 readProjectManagement · 所选项目 docs/project-management 下的 PROJECT.md、INDEX.md、条目和更新 [windows/server/project-management/store.mjs](<../../../windows/server/project-management/store.mjs>)
- 相关能力 [CAP-TASK-001](TASK.md#cap-task-001)、[CAP-TASK-003](TASK.md#cap-task-003)、[CAP-PROJ-008](PROJ.md#cap-proj-008)、[CAP-PROJ-010](PROJ.md#cap-proj-010)
- 差异 MCP 额外读取管理目录和进行中条目，员工项目跳过状态服务。网页状态接口直接读取 projectStatus.get。

## CAP-PROJ-010

### 按日历日期追溯项目活动

业务操作

按日期和时区偏移读取当天计数、活动和警告。project\_status 传日期时同时返回状态。

- 需求 [docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)、[docs/project-management/对外助手接口-功能清单.md#L81](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L81>)
- MCP project\_read · project\_activity · project、date（YYYY-MM-DD），可选 offset（分钟） [windows/server/external-assistant/project-tools.mjs](<../../../windows/server/external-assistant/project-tools.mjs>)
- MCP project\_read · project\_status · project、date，可选 offset [windows/server/external-assistant/project-tools.mjs](<../../../windows/server/external-assistant/project-tools.mjs>)
- 业务 readProjectDay · 活动索引与所选日期窗口内的外部助手事件 [windows/server/project-status/routes.mjs](<../../../windows/server/project-status/routes.mjs>)
- 相关能力 [CAP-PROJ-009](PROJ.md#cap-proj-009)
- 差异 GET /api/project-review/activity 已接入 readProjectDay。ui-feishu/src/AppRail.tsx 的“日历”按钮禁用，项目状态面板也没有选日控件。

## CAP-PROJ-011

### 浏览和刷新项目管理目录

业务操作

查看明确列入计划和进行中的条目、最近更新与分类。加载失败可重试。

- 需求 [docs/project-management/items/PM-001/item.md](<../../../docs/project-management/items/PM-001/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)、[docs/project-management/对外助手接口-功能清单.md#L82](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L82>)
- 网页 设置 → 项目管理 / 重新读取项目管理文件、分类展开 · refresh、details 展开 · GET /api/project-management?projectId=… [ui-feishu/shared/features/project-management/ProjectManagementApp.tsx](<../../../ui-feishu/shared/features/project-management/ProjectManagementApp.tsx>)
- MCP project\_read · project\_entries · project，可选 filter 匹配编号、标题、分类、状态或状态标签 [windows/server/external-assistant/project-tools.mjs](<../../../windows/server/external-assistant/project-tools.mjs>)
- 业务 projectFiles · 按目录记录解析项目名称和根目录 [windows/server/project-entries/scope.mjs](<../../../windows/server/project-entries/scope.mjs>)
- 业务 readProjectManagement · 所选项目 docs/project-management 下的 PROJECT.md、INDEX.md、条目和更新 [windows/server/project-management/store.mjs](<../../../windows/server/project-management/store.mjs>)
- 相关能力 [CAP-PROJ-002](PROJ.md#cap-proj-002)、[CAP-PROJ-007](PROJ.md#cap-proj-007)、[CAP-PROJ-008](PROJ.md#cap-proj-008)、[CAP-PROJ-012](PROJ.md#cap-proj-012)、[CAP-PROJ-013](PROJ.md#cap-proj-013)
- 差异 MCP 的 filter 只过滤 entries。网页按分类展开，未提供对应的文本筛选控件。

## CAP-PROJ-012

### 查看管理条目原话、更新和证据

业务操作

打开详情后按编号加载原话、分析、具体内容、预期效果、关联条目和证据，切换时中止上次请求。

- 需求 [docs/project-management/items/PM-001/item.md](<../../../docs/project-management/items/PM-001/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)、[docs/project-management/对外助手接口-功能清单.md#L83](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L83>)
- 网页 设置 → 项目管理 / 计划、分类、最近更新或关联条目 · openEntry · GET /api/project-management/entries/:entry?projectId=… [ui-feishu/shared/features/project-management/ProjectManagementApp.tsx](<../../../ui-feishu/shared/features/project-management/ProjectManagementApp.tsx>)
- MCP project\_read · project\_entry\_get · project、entry，例如 FEAT-017 [windows/server/external-assistant/project-tools.mjs](<../../../windows/server/external-assistant/project-tools.mjs>)
- 业务 readProjectManagementEntry · docs/project-management/items/\<编号\>/item.md 和 updates.md [windows/server/project-management/store.mjs](<../../../windows/server/project-management/store.mjs>)
- 相关能力 [CAP-PROJ-007](PROJ.md#cap-proj-007)、[CAP-PROJ-011](PROJ.md#cap-proj-011)
- 差异 网页路由和 MCP 均要求编号匹配 ^\[A-Z\]\[A-Z0-9\]+-\\d{3}$，索引中 BUG-20260926-01 这类长编号不匹配。

## CAP-PROJ-013

### 生成项目页面预览草稿

业务操作 · 生成草稿不会自动发布。

填写至少四个字符的需求，可指定位置。提交成功后重读目录显示结构化预览，保留草稿待讨论。每个项目保留最近 200 份。

- 需求 [docs/project-management/items/PM-001/item.md](<../../../docs/project-management/items/PM-001/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)、[docs/project-management/对外助手接口-功能清单.md#L84](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L84>)
- 网页 设置 → 项目管理 / 填写需求和位置 → 生成预览草稿 · submitPageDraft · POST /api/project-management/page-drafts?projectId=… [ui-feishu/shared/features/project-management/ProjectManagementApp.tsx](<../../../ui-feishu/shared/features/project-management/ProjectManagementApp.tsx>)
- MCP project\_draft\_create · project、requestId、content（4 至 2000 字符），可选 location、title [windows/server/external-assistant/project-tools.mjs](<../../../windows/server/external-assistant/project-tools.mjs>)
- 业务 projectFiles · 按目录记录解析项目名称和根目录 [windows/server/project-entries/scope.mjs](<../../../windows/server/project-entries/scope.mjs>)
- 业务 createProjectPageDraft · 所选项目的页面草稿 · runtime/project-page-drafts.json [windows/server/project-management/page-drafts.mjs](<../../../windows/server/project-management/page-drafts.mjs>)
- 相关能力 [CAP-PROJ-011](PROJ.md#cap-proj-011)、[CAP-PROJ-014](PROJ.md#cap-proj-014)
- 差异 网页提交 request 和 location，标题由服务生成。MCP 可另传 title，content 映射到 request。

## CAP-PROJ-014

### 查看页面草稿列表与内容

业务操作

目录加载时一并读取草稿，点击数量跳到卡片列表。助手可按草稿编号读单条。

- 需求 [docs/project-management/items/PM-001/item.md](<../../../docs/project-management/items/PM-001/item.md>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)、[docs/project-management/对外助手接口-功能清单.md#L85](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L85>)
- 网页 设置 → 项目管理 / 草稿数量 → 页面草稿卡片 · 点击 #page-drafts，查看 PageDraftCard · GET /api/project-management?projectId=… [ui-feishu/shared/features/project-management/ProjectManagementApp.tsx](<../../../ui-feishu/shared/features/project-management/ProjectManagementApp.tsx>)
- MCP project\_read · project\_drafts · 原动作=list，project，省略 draft 列出草稿；原动作=detail，project、draft 指定草稿编号 [windows/server/external-assistant/project-tools.mjs](<../../../windows/server/external-assistant/project-tools.mjs>)
- 业务 readProjectManagement · 所选项目 docs/project-management 下的 PROJECT.md、INDEX.md、条目和更新 [windows/server/project-management/store.mjs](<../../../windows/server/project-management/store.mjs>)
- 业务 readProjectPageDrafts · 所选项目的页面草稿 · runtime/project-page-drafts.json [windows/server/project-management/page-drafts.mjs](<../../../windows/server/project-management/page-drafts.mjs>)
- 业务 readProjectPageDraft · 所选项目的页面草稿 · runtime/project-page-drafts.json [windows/server/project-management/page-drafts.mjs](<../../../windows/server/project-management/page-drafts.mjs>)
- 相关能力 [CAP-PROJ-011](PROJ.md#cap-proj-011)、[CAP-PROJ-013](PROJ.md#cap-proj-013)

## CAP-PROJ-016

### 读取指定公开网页作为项目资料

业务操作 · 仅限无查询参数和登录信息的公开 HTTPS 页面。交办持续事项会建立记录，单次读取无需创建事项。

持续事项可指定最多三个公开地址，执行时读取并记录依据。单次读取工具直接返回来源、状态、类型、文本和截断标记。

- 需求 [docs/project-management/items/FEAT-028/item.md#L53](<../../../docs/project-management/items/FEAT-028/item.md#L53>)、[docs/project-management/items/FEAT-025/item.md#ai-parity](<../../../docs/project-management/items/FEAT-025/item.md#ai-parity>)、[docs/project-management/对外助手接口-功能清单.md#L192](<../../../docs/project-management/%E5%AF%B9%E5%A4%96%E5%8A%A9%E6%89%8B%E6%8E%A5%E5%8F%A3-%E5%8A%9F%E8%83%BD%E6%B8%85%E5%8D%95.md#L192>)
- 网页 Dot → 持续事项 / 添加文件或公开网页 → 公开网页 · submit · POST /api/dot/ongoing [ui-feishu/shared/features/dot/OngoingDot.tsx](<../../../ui-feishu/shared/features/dot/OngoingDot.tsx>)
- 网页 Dot → 持续事项 / 进展、成果和依据 · 展开 details · GET /api/dot/ongoing [ui-feishu/shared/features/dot/OngoingDot.tsx](<../../../ui-feishu/shared/features/dot/OngoingDot.tsx>)
- MCP public\_source\_read · project、publicRef，公开 HTTPS 地址 [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- MCP dot\_ongoing\_create · project、requestId、goal、publicRefs，外部助手需同项目 thread，仅用于已授权的持续事项 [windows/server/dot/tools.mjs](<../../../windows/server/dot/tools.mjs>)
- 业务 create · 事项目标、授权项目与指定的公开地址 [windows/server/dot/ongoing.mjs#L138](<../../../windows/server/dot/ongoing.mjs#L138>)
- 业务 readSources · 事项范围中的 publicRefs 和结果依据 [windows/server/dot/ongoing.mjs](<../../../windows/server/dot/ongoing.mjs>)
- 业务 publicSource · 通过 publicSourceUrl 校验的公开页面响应，最多读取 200000 字节 [windows/server/external-assistant/public-source.mjs](<../../../windows/server/external-assistant/public-source.mjs>)
- 相关能力 [CAP-MEDIA-013](MEDIA.md#cap-media-013)、[CAP-MEDIA-015](MEDIA.md#cap-media-015)
- 差异 网页通过持续事项使用公开来源，没有独立的即时读取控件。public\_source\_read 接受具体地址，未提供关键词搜索。
