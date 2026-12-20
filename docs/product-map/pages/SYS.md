# 工作台、系统与数据（SYS）

由 validate.mjs 生成，请修改 [领域目录](../catalog/SYS.json)。

| 编号 | 操作 | 别名 | 网页入口 | MCP |
| --- | --- | --- | --- | --- |
| [CAP-SYS-001](#cap-sys-001) | 查看设备连接和服务状态 |  | 设置 · 设备与更新 / 设备连接 | system\_view · system\_status |
| [CAP-SYS-002](#cap-sys-002) | 检查网页版本 |  | 网页 / 启动或恢复连接时检查更新 | system\_view · version\_get |
| [CAP-SYS-003](#cap-sys-003) | 查看“网页已更新”公告并刷新 |  | 网页已更新 / 刷新网页 | instance\_admin · web\_update |
| [CAP-SYS-004](#cap-sys-004) | 刷新会话驻留状态 |  | 消息列表 / 刷新会话 | system\_view · thread\_residency |
| [CAP-SYS-005](#cap-sys-005) | 按项目续读外部助手活动 |  | 设置 · 外部助手活动 / 查看范围 → 活动时间线 | system\_view · events\_read<br>system\_view · external\_activity\_list |
| [CAP-SYS-006](#cap-sys-006) | 查看调用异常与拒绝记录 |  | 外部助手活动 / 活动时间线 → 项目或接入与目录查询 | system\_view · diagnostics\_list |
| [CAP-SYS-007](#cap-sys-007) | 记录功能使用和操作结果 |  | 对话详情 · 活动 / 展开话题 | system\_view · feature\_use |
| [CAP-SYS-008](#cap-sys-008) | 查看当前任务与目标进度 |  | 工作台 / 当前任务 → 任务列表／刷新当前任务 | system\_view · workspace\_current\_tasks<br>system\_view · workspace\_get |
| [CAP-SYS-009](#cap-sys-009) | 查看自动化任务和执行记录 |  | 工作台 / 自动化任务 → 查看全部与执行记录<br>对话详情 / 查看全部日程 | system\_view · schedule\_list |
| [CAP-SYS-010](#cap-sys-010) | 查看与编辑工作台布局 |  | 工作台 / 编辑布局／完成编辑<br>工作台 · 编辑布局 / 框选、移动、缩放、固定、移除组件 | workspace\_personal · workspace\_layout\_get<br>workspace\_personal · workspace\_tile\_set |
| [CAP-SYS-011](#cap-sys-011) | 针对工作台区域发送需求 |  | 工作台 / 组件菜单 → 针对该区域对话 → 发送 | conv\_delivery · workspace\_tile\_message |
| [CAP-SYS-012](#cap-sys-012) | 读取和保存个人显示偏好 |  | 消息列表 / 全部会话／来自用户／来自助手／员工会话<br>模型能力榜 / 隐藏模型<br>项目状态 / 展开项目进度条目 | workspace\_personal · workspace\_preference\_get<br>workspace\_personal · workspace\_preference\_set |
| [CAP-SYS-013](#cap-sys-013) | 检查电脑组件和系统权限 |  |  | instance\_admin · computer\_capabilities<br>computer\_control · computer\_permissions |
| [CAP-SYS-014](#cap-sys-014) | 使用本机屏幕和键鼠操作 |  |  | computer\_control · computer\_screenshot<br>computer\_control · computer\_click<br>computer\_control · computer\_type\_text<br>computer\_control · computer\_press\_key<br>computer\_control · computer\_scroll<br>computer\_control · computer\_open\_url |
| [CAP-SYS-015](#cap-sys-015) | 查看审批收件箱和处理结果 |  | 外部助手活动 / 查看范围 → 等待本人审批 | approval · approval\_list |
| [CAP-SYS-016](#cap-sys-016) | 提交操作提案或请求本人办理 |  |  | approval · approval\_request<br>approval · owner\_action\_request |
| [CAP-SYS-017](#cap-sys-017) | 本人批准、驳回或确认已完成 |  | 外部助手活动 / 等待本人审批 → 批准／驳回／本人已完成 |  |
| [CAP-SYS-018](#cap-sys-018) | 查看和展开话题记录及周期总结 |  | 对话详情 · 活动 / 话题记录 → 展开／收起 | conv\_context · topic\_list<br>conv\_context · topic\_get |
| [CAP-SYS-019](#cap-sys-019) | 记录或更新进行中轮次的话题草稿 |  |  | conv\_context · topic\_draft\_put |
| [CAP-SYS-020](#cap-sys-020) | 查看画像候选和已生效规则 |  |  | conv\_context · profile\_candidates<br>conv\_context · profile\_rules |
| [CAP-SYS-021](#cap-sys-021) | 提交画像候选 |  |  | conv\_context · profile\_propose |
| [CAP-SYS-022](#cap-sys-022) | 处理待审画像候选 |  |  | approval · owner\_action\_request |
| [CAP-SYS-023](#cap-sys-023) | 申请发布、部署或回退 |  |  | approval\_config · deployment\_request |
| [CAP-SYS-024](#cap-sys-024) | 申请重启或维护服务 |  |  | approval\_config · maintenance\_request |
| [CAP-SYS-025](#cap-sys-025) | 申请删除指定数据 |  |  | approval · data\_delete\_request |
| [CAP-SYS-026](#cap-sys-026) | 申请仓库变更或推送 |  |  | approval\_config · repository\_change\_request |
| [CAP-SYS-027](#cap-sys-027) | 创建项目代码修复任务 |  |  | project\_assignment · repair\_task\_create |
| [CAP-SYS-028](#cap-sys-028) | 查看修复任务结果和代码差异 |  | 对话详情 · 活动 / 展开关联后台任务 | project\_task · repair\_diff |
| [CAP-SYS-029](#cap-sys-029) | 查询项目分支和近期提交 |  |  | system\_view · repository\_get |
| [CAP-SYS-030](#cap-sys-030) | 打开 Dot 工作简报（本阶段未展开） |  | 主导航 / Dot | dot\_briefing |
| [CAP-SYS-031](#cap-sys-031) | 展开当前轮次的执行活动 |  | 对话正文 / 执行状态栏 → 展开／收起 | conv\_queue · activity\_list |
| [CAP-SYS-032](#cap-sys-032) | 查看公网入口配置和连接进程状态 |  |  | instance\_admin · ingress\_status |
| [CAP-SYS-033](#cap-sys-033) | 查看和刷新钱包用量、余额与分组倍率 |  | 标题栏 / 钱包 → 刷新用量 | instance\_admin · usage\_get |
| [CAP-SYS-034](#cap-sys-034) | 获取授权对象的站内链接 |  |  | system\_view · share\_link |
| [CAP-SYS-035](#cap-sys-035) | 申请由本人对外发送 |  |  | approval · external\_send\_request |

## CAP-SYS-001

### 查看设备连接和服务状态

业务操作

网页显示设备名称和连接状态。助手读取设备名称、启动时间与网页版本。

- 需求 [docs/project-management/items/FEAT-009/item.md](<../../../docs/project-management/items/FEAT-009/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 设置 · 设备与更新 / 设备连接 · DeviceStatus · GET /api/device [ui-feishu/shared/features/device/SystemPanel.tsx](<../../../ui-feishu/shared/features/device/SystemPanel.tsx>)
- MCP system\_view · system\_status [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 createSystemRoutes · 服务设备信息 [windows/server/http/system-routes.mjs](<../../../windows/server/http/system-routes.mjs>)
- 业务 createWebVersionReader · 网页构建标识与构建时间 [windows/server/app-update/web-version.mjs](<../../../windows/server/app-update/web-version.mjs>)
- 相关能力 [CAP-SYS-002](SYS.md#cap-sys-002)、[CAP-SYS-004](SYS.md#cap-sys-004)
- 差异 工具固定返回 health=ready，网页连接指示随实时连接变化。

## CAP-SYS-002

### 检查网页版本

业务操作

比较构建版本，发现更新后显示通知。

- 需求 [docs/project-management/items/FEAT-009/item.md](<../../../docs/project-management/items/FEAT-009/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 网页 / 启动或恢复连接时检查更新 · fetchWebVersion · GET /api/version [ui-feishu/shared/features/app-update/hooks/useAppUpdate.ts](<../../../ui-feishu/shared/features/app-update/hooks/useAppUpdate.ts>)
- MCP system\_view · version\_get [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- 业务 createWebVersionReader · 网页构建标识与构建时间 [windows/server/app-update/web-version.mjs](<../../../windows/server/app-update/web-version.mjs>)
- 业务 createVersionRoutes · 当前网页版本 [windows/server/app-update/routes.mjs](<../../../windows/server/app-update/routes.mjs>)
- 相关能力 [CAP-SYS-003](SYS.md#cap-sys-003)
- 差异 version\_get 只返回 buildId 和 builtAt，缺少后端版本和变更日志。

## CAP-SYS-003

### 查看“网页已更新”公告并刷新

业务操作 · 工具限个人主项目。

有新版时可立即刷新，也可等页面空闲自动刷新。助手发出检查通知，已连接网页收到后重新查询版本。

- 需求 [docs/project-management/items/FEAT-009/item.md](<../../../docs/project-management/items/FEAT-009/item.md>)
- 网页 网页已更新 / 刷新网页 · update.applyUpdate [ui-feishu/shared/features/app-update/components/AppUpdateNotice.tsx](<../../../ui-feishu/shared/features/app-update/components/AppUpdateNotice.tsx>)
- MCP instance\_admin · web\_update [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 useAppUpdate · 当前构建、服务工作线程及页面空闲状态 [ui-feishu/shared/features/app-update/hooks/useAppUpdate.ts](<../../../ui-feishu/shared/features/app-update/hooks/useAppUpdate.ts>)
- 业务 externalTools · 成功写操作广播 feature\_changed [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- 相关能力 [CAP-SYS-002](SYS.md#cap-sys-002)
- 差异 工具回执 accepted 只代表已受理检查，不表示各网页已刷新。

## CAP-SYS-004

### 刷新会话驻留状态

业务操作

按已载入内存的线程标记会话，助手结果限项目内对话。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 消息列表 / 刷新会话 · residency.refresh · GET /api/thread-residency [ui-feishu/shared/features/project-directory/components/ConversationList.tsx](<../../../ui-feishu/shared/features/project-directory/components/ConversationList.tsx>)
- MCP system\_view · thread\_residency [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 readLoadedThreads · 模型渠道已加载的线程编号 [windows/server/http/request-handler.mjs](<../../../windows/server/http/request-handler.mjs>)
- 相关能力 [CAP-SYS-001](SYS.md#cap-sys-001)

## CAP-SYS-005

### 按项目续读外部助手活动

业务操作

按范围查看调用人、工具、时间、状态和调用编号。按游标继续读取。

- 需求 [docs/project-management/items/FEAT-026/item.md](<../../../docs/project-management/items/FEAT-026/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 设置 · 外部助手活动 / 查看范围 → 活动时间线 · setProject · GET /api/external-assistant?project=…&after=… [ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx](<../../../ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx>)
- MCP system\_view · events\_read · after、limit [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- MCP system\_view · external\_activity\_list · after [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- 业务 projectEvents · 按项目和游标读取调用及结果 · runtime/project-activity/ [windows/server/external-assistant/project-events.mjs](<../../../windows/server/external-assistant/project-events.mjs>)
- 相关能力 [CAP-SYS-006](SYS.md#cap-sys-006)、[CAP-SYS-007](SYS.md#cap-sys-007)、[CAP-SYS-015](SYS.md#cap-sys-015)
- 差异 两个工具都调用 events.list，只有 events\_read 提供 limit 参数。

## CAP-SYS-006

### 查看调用异常与拒绝记录

业务操作

网页逐条查看状态。助手合并项目失败、中断、拒绝及本人接入拒绝记录。

- 需求 [docs/project-management/items/FEAT-026/item.md](<../../../docs/project-management/items/FEAT-026/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 外部助手活动 / 活动时间线 → 项目或接入与目录查询 · setProject · GET /api/external-assistant?project=… [ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx](<../../../ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx>)
- MCP system\_view · diagnostics\_list · after，可续读诊断游标 [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 diagnostics · 项目事件与 @access 中当前调用者的拒绝事件 [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 projectEvents · 按项目和游标读取调用及结果 · runtime/project-activity/ [windows/server/external-assistant/project-events.mjs](<../../../windows/server/external-assistant/project-events.mjs>)
- 相关能力 [CAP-SYS-005](SYS.md#cap-sys-005)
- 差异 网页没有同一异常筛选视图，工具仅支持游标，未提供时间段和类型参数。

## CAP-SYS-007

### 记录功能使用和操作结果

业务操作

展开话题等客户端操作按功能名上报，服务端同时记录请求和执行结果。

- 需求 [docs/project-management/items/FEAT-026/item.md](<../../../docs/project-management/items/FEAT-026/item.md>)
- 网页 对话详情 · 活动 / 展开话题 · recordUse · POST /api/feature-use [ui-feishu/shared/features/status-panel/StatusPanel.tsx](<../../../ui-feishu/shared/features/status-panel/StatusPanel.tsx>)
- MCP system\_view · feature\_use · project、feature（展开话题用 topic\_get） [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- 业务 featureUsage · 客户端动作、请求及完成状态 [windows/server/http/feature-usage.mjs](<../../../windows/server/http/feature-usage.mjs>)
- 相关能力 [CAP-SYS-005](SYS.md#cap-sys-005)、[CAP-SYS-006](SYS.md#cap-sys-006)
- 差异 网页没有全量使用记录浏览控件，注册工具也没有全量查询入口。项目活动只覆盖部分操作。

## CAP-SYS-008

### 查看当前任务与目标进度

业务操作

查看执行状态、目标及最近任务预览，点任务行进入关联会话。

- 需求 [docs/project-management/items/FEAT-023/item.md](<../../../docs/project-management/items/FEAT-023/item.md>)、[docs/project-management/items/FEAT-018/item.md](<../../../docs/project-management/items/FEAT-018/item.md>)
- 网页 工作台 / 当前任务 → 任务列表／刷新当前任务 · onClick · GET /api/session/goal [ui-feishu/shared/features/desktop/CurrentTasksWidget.tsx](<../../../ui-feishu/shared/features/desktop/CurrentTasksWidget.tsx>)
- MCP system\_view · workspace\_current\_tasks [windows/server/external-assistant/desktop-tools.mjs](<../../../windows/server/external-assistant/desktop-tools.mjs>)
- MCP system\_view · workspace\_get · 项目任务与关联计划 [windows/server/external-assistant/workspace-tools.mjs](<../../../windows/server/external-assistant/workspace-tools.mjs>)
- 业务 collectCurrentTasks · 项目目录、线程执行状态和目标 [windows/server/desktop/currentTasks.mjs](<../../../windows/server/desktop/currentTasks.mjs>)
- 业务 registerWorkspaceTools · 项目任务和关联日程 [windows/server/external-assistant/workspace-tools.mjs](<../../../windows/server/external-assistant/workspace-tools.mjs>)
- 相关能力 [CAP-SYS-009](SYS.md#cap-sys-009)、[CAP-SYS-010](SYS.md#cap-sys-010)
- 差异 workspace\_get 汇总项目任务和计划，未按当前任务组件规则生成预览。

## CAP-SYS-009

### 查看自动化任务和执行记录

业务操作

查看任务、日程和执行记录，可刷新或按启用状态筛选。助手按授权项目或线程筛选。

- 需求 [docs/project-management/items/FEAT-023/item.md](<../../../docs/project-management/items/FEAT-023/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 工作台 / 自动化任务 → 查看全部与执行记录 · open · GET /api/desktop/automations [ui-feishu/shared/features/desktop/AutomationsWidget.tsx](<../../../ui-feishu/shared/features/desktop/AutomationsWidget.tsx>)
- 网页 对话详情 / 查看全部日程 · select · GET /api/session/status-panel?section=schedules [ui-feishu/shared/features/status-panel/StatusPanel.tsx](<../../../ui-feishu/shared/features/status-panel/StatusPanel.tsx>)
- MCP system\_view · schedule\_list · thread 可选 [windows/server/external-assistant/workspace-tools.mjs](<../../../windows/server/external-assistant/workspace-tools.mjs>)
- 业务 readDesktopAutomations · 桌面自动化数据 [windows/server/desktop/desktop-automations.mjs](<../../../windows/server/desktop/desktop-automations.mjs>)
- 业务 scopeDesktopAutomations · 项目绑定的线程范围 [windows/server/desktop/desktop-automations.mjs](<../../../windows/server/desktop/desktop-automations.mjs>)
- 相关能力 [CAP-SYS-008](SYS.md#cap-sys-008)

## CAP-SYS-010

### 查看与编辑工作台布局

业务操作 · 助手仅操作个人主项目布局。

读取组件和布局版本，新增区域或修改位置、尺寸、内容及固定状态。版本过期时需重读布局。

- 需求 [docs/project-management/items/FEAT-023/item.md](<../../../docs/project-management/items/FEAT-023/item.md>)
- 网页 工作台 / 编辑布局／完成编辑 · setEditing · GET /api/desktop/workspace [ui-feishu/shared/features/desktop/WorkspacePanel.tsx](<../../../ui-feishu/shared/features/desktop/WorkspacePanel.tsx>)
- 网页 工作台 · 编辑布局 / 框选、移动、缩放、固定、移除组件 · onPointerDown、workspace.update、workspace.remove · POST /api/desktop/workspace [ui-feishu/shared/features/desktop/EditableDesktop.tsx](<../../../ui-feishu/shared/features/desktop/EditableDesktop.tsx>)
- MCP workspace\_personal · workspace\_layout\_get [windows/server/external-assistant/desktop-tools.mjs](<../../../windows/server/external-assistant/desktop-tools.mjs>)
- MCP workspace\_personal · workspace\_tile\_set · revision、id、changes 或 remove [windows/server/external-assistant/desktop-tools.mjs](<../../../windows/server/external-assistant/desktop-tools.mjs>)
- 业务 editTile · 组件列表和修改内容 [windows/server/desktop/layout.mjs](<../../../windows/server/desktop/layout.mjs>)
- 业务 createWorkspaceRoutes · 按 key 和 scope 读取或按 revision 保存 · runtime/desktop-workspace.json [windows/server/desktop/workspace.mjs](<../../../windows/server/desktop/workspace.mjs>)
- 相关能力 [CAP-SYS-011](SYS.md#cap-sys-011)、[CAP-SYS-012](SYS.md#cap-sys-012)

## CAP-SYS-011

### 针对工作台区域发送需求

业务操作

选中区域后编辑草稿，发送时附带区域信息并交给真实会话。取消退出编辑。

- 需求 [docs/project-management/items/FEAT-023/item.md](<../../../docs/project-management/items/FEAT-023/item.md>)
- 网页 工作台 / 组件菜单 → 针对该区域对话 → 发送 · submit [ui-feishu/shared/features/desktop/WorkspacePanel.tsx](<../../../ui-feishu/shared/features/desktop/WorkspacePanel.tsx>)
- MCP conv\_delivery · workspace\_tile\_message · id、revision、thread、text [windows/server/external-assistant/desktop-tools.mjs](<../../../windows/server/external-assistant/desktop-tools.mjs>)
- 业务 tileMessage · 选中组件与输入正文 [windows/server/desktop/layout.mjs](<../../../windows/server/desktop/layout.mjs>)
- 业务 registerDesktopTools · 校验布局版本及目标会话后调用 museMessages.submit [windows/server/external-assistant/desktop-tools.mjs](<../../../windows/server/external-assistant/desktop-tools.mjs>)
- 相关能力 [CAP-SYS-010](SYS.md#cap-sys-010)

## CAP-SYS-012

### 读取和保存个人显示偏好

业务操作

读取偏好和版本，按版本保存来源筛选、隐藏模型或项目展开项。

- 需求 [docs/project-management/items/FEAT-023/item.md](<../../../docs/project-management/items/FEAT-023/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 消息列表 / 全部会话／来自用户／来自助手／员工会话 · onOriginsChange · /api/desktop/workspace [ui-feishu/shared/features/project-directory/components/ConversationList.tsx](<../../../ui-feishu/shared/features/project-directory/components/ConversationList.tsx>)
- 网页 模型能力榜 / 隐藏模型 · persistModels · /api/desktop/workspace [ui-feishu/shared/features/intelligence-efficiency/components/IntelligenceEfficiencyControl.tsx](<../../../ui-feishu/shared/features/intelligence-efficiency/components/IntelligenceEfficiencyControl.tsx>)
- 网页 项目状态 / 展开项目进度条目 · useWorkspacePreference · /api/desktop/workspace [ui-feishu/shared/features/project-status/ProjectStatusControl.tsx](<../../../ui-feishu/shared/features/project-status/ProjectStatusControl.tsx>)
- MCP workspace\_personal · workspace\_preference\_get · key 为 origins、hiddenModels 或 expanded [windows/server/external-assistant/desktop-tools.mjs](<../../../windows/server/external-assistant/desktop-tools.mjs>)
- MCP workspace\_personal · workspace\_preference\_set · key、value、revision [windows/server/external-assistant/desktop-tools.mjs](<../../../windows/server/external-assistant/desktop-tools.mjs>)
- 业务 createWorkspaceRoutes · 按 key 和 scope 读取或按 revision 保存 · runtime/desktop-workspace.json [windows/server/desktop/workspace.mjs](<../../../windows/server/desktop/workspace.mjs>)
- 相关能力 [CAP-SYS-010](SYS.md#cap-sys-010)

## CAP-SYS-013

### 检查电脑组件和系统权限

业务操作 · computer\_capabilities 限个人主项目，computer\_permissions 要求 Negus 会话运行身份。

检查本机自动化组件是否安装及辅助功能、屏幕录制权限。查询权限不会弹出授权提示。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP instance\_admin · computer\_capabilities [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- MCP computer\_control · computer\_permissions [windows/server/computer-control/computer-tools.mjs](<../../../windows/server/computer-control/computer-tools.mjs>)
- 业务 registerSystemTools · 本机辅助程序是否存在及 permissions 返回值 [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 nativeCommand · macOS 辅助程序权限状态 [windows/server/computer-control/computer-tools.mjs](<../../../windows/server/computer-control/computer-tools.mjs>)
- 相关能力 [CAP-SYS-014](SYS.md#cap-sys-014)
- 差异 网页设备连接面板没有电脑权限检查控件。两入口均通过 nativeCommand 调用同一组件。

## CAP-SYS-014

### 使用本机屏幕和键鼠操作

业务操作 · 仅限 Negus 会话运行身份，逐次核验授权。

按工具分别截取主屏、点击、输入、按键、滚动或打开网址。锁屏时拒绝这些操作。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP computer\_control · computer\_screenshot [windows/server/computer-control/computer-tools.mjs](<../../../windows/server/computer-control/computer-tools.mjs>)
- MCP computer\_control · computer\_click [windows/server/computer-control/computer-tools.mjs](<../../../windows/server/computer-control/computer-tools.mjs>)
- MCP computer\_control · computer\_type\_text [windows/server/computer-control/computer-tools.mjs](<../../../windows/server/computer-control/computer-tools.mjs>)
- MCP computer\_control · computer\_press\_key [windows/server/computer-control/computer-tools.mjs](<../../../windows/server/computer-control/computer-tools.mjs>)
- MCP computer\_control · computer\_scroll [windows/server/computer-control/computer-tools.mjs](<../../../windows/server/computer-control/computer-tools.mjs>)
- MCP computer\_control · computer\_open\_url [windows/server/computer-control/computer-tools.mjs](<../../../windows/server/computer-control/computer-tools.mjs>)
- 业务 registerComputerTools · 调用身份和授权范围 [windows/server/computer-control/computer-tools.mjs](<../../../windows/server/computer-control/computer-tools.mjs>)
- 业务 nativeCommand · 本机锁屏状态与系统辅助程序 [windows/server/computer-control/computer-tools.mjs](<../../../windows/server/computer-control/computer-tools.mjs>)
- 相关能力 [CAP-SYS-013](SYS.md#cap-sys-013)
- 差异 网页没有对应实机操作面板。

## CAP-SYS-015

### 查看审批收件箱和处理结果

业务操作

选项目查看待处理的成果和操作。助手默认查询待审项，也可按编号查已结束的申请。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 外部助手活动 / 查看范围 → 等待本人审批 · setProject · GET /api/external-assistant?waiting=… [ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx](<../../../ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx>)
- MCP approval · approval\_list · id 或 pendingOnly [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- 业务 list · 根据项目审批事件还原申请、决定和执行结果 [windows/server/external-assistant/approvals.mjs](<../../../windows/server/external-assistant/approvals.mjs>)
- 业务 reviews · 项目成果的当前版本和审核决定 [windows/server/external-assistant/project-data.mjs#L85](<../../../windows/server/external-assistant/project-data.mjs#L85>)
- 相关能力 [CAP-SYS-005](SYS.md#cap-sys-005)、[CAP-SYS-016](SYS.md#cap-sys-016)、[CAP-SYS-017](SYS.md#cap-sys-017)
- 差异 网页收件箱只列待审项，已处理记录需查看活动时间线。

## CAP-SYS-016

### 提交操作提案或请求本人办理

业务操作 · 本人办理请求由本人确认完成或驳回。

提交指定操作、对象、版本和原因，或请本人在原功能办理并确认。用申请编号查询处理进度。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP approval · approval\_request · operation、target、revision、reason，operation 限预设提案类型 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- MCP approval · owner\_action\_request · target 为公开对象，ownerAction=review 请求本人处理审批 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 request · 项目、发起身份、申请编号及目标版本生成的提案指纹 · 项目审批事件 [windows/server/external-assistant/approvals.mjs](<../../../windows/server/external-assistant/approvals.mjs>)
- 相关能力 [CAP-SYS-015](SYS.md#cap-sys-015)、[CAP-SYS-017](SYS.md#cap-sys-017)、[CAP-SYS-023](SYS.md#cap-sys-023)、[CAP-SYS-024](SYS.md#cap-sys-024)、[CAP-SYS-025](SYS.md#cap-sys-025)、[CAP-SYS-026](SYS.md#cap-sys-026)
- 差异 网页仅提供收件和决定入口，没有对应的提案提交控件。

## CAP-SYS-017

### 本人批准、驳回或确认已完成

业务操作 · 仅本人在网页确认，已批准和执行成功分别记录。

确认后按指纹核对操作申请，成果按版本审核。带执行计划的申请获批后另记执行结果，执行失败时页面提示检查项目活动和对象版本。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 外部助手活动 / 等待本人审批 → 批准／驳回／本人已完成 · act(review) · POST /api/external-assistant [ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx](<../../../ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx>)
- 业务 externalRoutes · 本人身份、成果版本或操作指纹 [windows/server/external-assistant/routes.mjs](<../../../windows/server/external-assistant/routes.mjs>)
- 业务 decide · 待审状态、决定和执行计划 [windows/server/external-assistant/approvals.mjs](<../../../windows/server/external-assistant/approvals.mjs>)
- 业务 executeApproved · 复核授权和对象版本后执行已支持的操作 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 相关能力 [CAP-SYS-015](SYS.md#cap-sys-015)、[CAP-SYS-016](SYS.md#cap-sys-016)
- 差异 注册工具只支持请求和查询，未开放代本人决定的动作。

## CAP-SYS-018

### 查看和展开话题记录及周期总结

业务操作

按日期浏览已发布话题，展开单条或周期总结查看需求、进度和结果。

- 需求 [docs/project-management/items/FEAT-001/对话详情.md](<../../../docs/project-management/items/FEAT-001/%E5%AF%B9%E8%AF%9D%E8%AF%A6%E6%83%85.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 对话详情 · 活动 / 话题记录 → 展开／收起 · disclosure · GET /api/session/status-panel?section=topics&threadId=… [ui-feishu/shared/features/status-panel/StatusPanel.tsx](<../../../ui-feishu/shared/features/status-panel/StatusPanel.tsx>)
- MCP conv\_context · topic\_list · thread [windows/server/external-assistant/conversation-tools.mjs](<../../../windows/server/external-assistant/conversation-tools.mjs>)
- MCP conv\_context · topic\_get · thread、topic [windows/server/external-assistant/conversation-tools.mjs](<../../../windows/server/external-assistant/conversation-tools.mjs>)
- 业务 statusPanelRoute · 对话授权和话题分区 [windows/server/status-panel/route.mjs](<../../../windows/server/status-panel/route.mjs>)
- 业务 readTopics · 已存话题与当前日期的周期投影 [windows/server/status-panel/topics.mjs](<../../../windows/server/status-panel/topics.mjs>)
- 相关能力 [CAP-SYS-019](SYS.md#cap-sys-019)、[CAP-SYS-020](SYS.md#cap-sys-020)

## CAP-SYS-019

### 记录或更新进行中轮次的话题草稿

业务操作 · 限调用助手本人拥有的活跃轮次。

按线程和轮次写入标题、主线与摘要，可携带话题编号。写入返回 draft，轮次成功后才进入话题记录。

- 需求 [docs/project-management/items/FEAT-001/对话详情.md](<../../../docs/project-management/items/FEAT-001/%E5%AF%B9%E8%AF%9D%E8%AF%A6%E6%83%85.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP conv\_context · topic\_draft\_put · thread、turn、topic 可选、title、mainline、summary [windows/server/external-assistant/workspace-tools.mjs](<../../../windows/server/external-assistant/workspace-tools.mjs>)
- 业务 topicWriter · 当前轮次草稿及发布状态 [windows/server/status-panel/topics.mjs](<../../../windows/server/status-panel/topics.mjs>)
- 业务 put · 线程、轮次和话题内容 [windows/server/status-panel/topics.mjs](<../../../windows/server/status-panel/topics.mjs>)
- 相关能力 [CAP-SYS-018](SYS.md#cap-sys-018)、[CAP-SYS-021](SYS.md#cap-sys-021)
- 差异 网页展示发布结果，没有手工编辑该草稿的控件。

## CAP-SYS-020

### 查看画像候选和已生效规则

业务操作

按对话的已发布话题和轮次筛选候选。规则列表只返回 approved 候选中的规则及来源。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP conv\_context · profile\_candidates · thread [windows/server/external-assistant/workspace-tools.mjs](<../../../windows/server/external-assistant/workspace-tools.mjs>)
- MCP conv\_context · profile\_rules · thread [windows/server/external-assistant/workspace-tools.mjs](<../../../windows/server/external-assistant/workspace-tools.mjs>)
- 业务 listProfileCandidates · 画像候选状态与话题、轮次关联 [windows/server/settings/profile-service.mjs](<../../../windows/server/settings/profile-service.mjs>)
- 业务 candidates · 已存话题编号及轮次集合 [windows/server/external-assistant/workspace-tools.mjs](<../../../windows/server/external-assistant/workspace-tools.mjs>)
- 相关能力 [CAP-SYS-018](SYS.md#cap-sys-018)、[CAP-SYS-021](SYS.md#cap-sys-021)、[CAP-SYS-022](SYS.md#cap-sys-022)
- 差异 GET /api/session/profile-candidates 按全局状态读取，网页未接入。MCP 按对话筛选，规则列表只含候选来源。

## CAP-SYS-021

### 提交画像候选

业务操作 · 话题已发布且对应轮次属于当前助手。

临时偏好返回 skipped。长期规则经去重后尝试写入，超出容量时留在待处理队列。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP conv\_context · profile\_propose · thread、topic、turn、rule、reference 可选 [windows/server/external-assistant/workspace-tools.mjs](<../../../windows/server/external-assistant/workspace-tools.mjs>)
- 业务 addProfileCandidate · 候选规则、话题来源和画像容量 · USER\_PROFILE.md 和候选记录 [windows/server/settings/profile-service.mjs](<../../../windows/server/settings/profile-service.mjs>)
- 相关能力 [CAP-SYS-019](SYS.md#cap-sys-019)、[CAP-SYS-020](SYS.md#cap-sys-020)、[CAP-SYS-022](SYS.md#cap-sys-022)
- 差异 网页没有直接提交候选的控件。

## CAP-SYS-022

### 处理待审画像候选

业务操作

请求本人处理候选。服务端按候选编号批准或驳回，批准时仍超出容量会返回 409。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP approval · owner\_action\_request · ownerAction=profile\_review，target 为公开候选标识 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 request · 项目、发起身份、申请编号及目标版本生成的提案指纹 · 项目审批事件 [windows/server/external-assistant/approvals.mjs](<../../../windows/server/external-assistant/approvals.mjs>)
- 业务 approveProfileCandidate · 待处理候选和画像容量 [windows/server/settings/profile-service.mjs](<../../../windows/server/settings/profile-service.mjs>)
- 业务 rejectProfileCandidate · 待处理候选编号 [windows/server/settings/profile-service.mjs](<../../../windows/server/settings/profile-service.mjs>)
- 相关能力 [CAP-SYS-020](SYS.md#cap-sys-020)、[CAP-SYS-021](SYS.md#cap-sys-021)、[CAP-SYS-017](SYS.md#cap-sys-017)
- 差异 POST /api/session/profile-candidates 提供 approve 和 reject，网页没有对应控件。本人办理请求只登记反馈，不会调用候选处理接口。

## CAP-SYS-023

### 申请发布、部署或回退

业务操作 · 申请与实际执行分开，审批状态只记录本人决定。

提交发布对象、版本和理由。批准只登记决定，实际部署或回退由本人执行。

- 需求 [docs/project-management/items/FEAT-009/item.md](<../../../docs/project-management/items/FEAT-009/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP approval\_config · deployment\_request · target、revision、reason [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 request · 项目、发起身份、申请编号及目标版本生成的提案指纹 · 项目审批事件 [windows/server/external-assistant/approvals.mjs](<../../../windows/server/external-assistant/approvals.mjs>)
- 业务 registerApprovals · 提案类型 deployment，不携带执行计划 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 相关能力 [CAP-SYS-016](SYS.md#cap-sys-016)、[CAP-SYS-017](SYS.md#cap-sys-017)
- 差异 网页仅提供收件和决定入口，没有对应的提案提交控件。

## CAP-SYS-024

### 申请重启或维护服务

业务操作 · 申请与实际执行分开，审批状态只记录本人决定。

在目标和原因中写明重启或维护要求。审批记录不触发服务重启，也不切换维护窗口。

- 需求 [docs/project-management/items/FEAT-009/item.md](<../../../docs/project-management/items/FEAT-009/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP approval\_config · maintenance\_request · target、revision、reason [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 request · 项目、发起身份、申请编号及目标版本生成的提案指纹 · 项目审批事件 [windows/server/external-assistant/approvals.mjs](<../../../windows/server/external-assistant/approvals.mjs>)
- 业务 registerApprovals · 提案类型 maintenance，不携带执行计划 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 相关能力 [CAP-SYS-016](SYS.md#cap-sys-016)、[CAP-SYS-017](SYS.md#cap-sys-017)
- 差异 网页仅提供收件和决定入口，没有对应的提案提交控件。
- 差异 注册表没有独立重启工具，maintenance\_request 没有重启、时长或模式参数。

## CAP-SYS-025

### 申请删除指定数据

业务操作 · 申请与实际执行分开，审批状态只记录本人决定。

指定对象及版本，目标拒绝星号通配。批准后仍需本人实际删除。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP approval · data\_delete\_request · target、revision、reason [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 request · 项目、发起身份、申请编号及目标版本生成的提案指纹 · 项目审批事件 [windows/server/external-assistant/approvals.mjs](<../../../windows/server/external-assistant/approvals.mjs>)
- 业务 registerApprovals · 提案类型 data\_delete，不携带执行计划 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 相关能力 [CAP-SYS-016](SYS.md#cap-sys-016)、[CAP-SYS-017](SYS.md#cap-sys-017)
- 差异 网页仅提供收件和决定入口，没有对应的提案提交控件。

## CAP-SYS-026

### 申请仓库变更或推送

业务操作 · 申请与实际执行分开，审批状态只记录本人决定。

指定仓库变更目标和版本，批准后仍需本人操作仓库。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP approval\_config · repository\_change\_request · target、revision、reason [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 request · 项目、发起身份、申请编号及目标版本生成的提案指纹 · 项目审批事件 [windows/server/external-assistant/approvals.mjs](<../../../windows/server/external-assistant/approvals.mjs>)
- 业务 registerApprovals · 提案类型 repository\_change，不携带执行计划 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 相关能力 [CAP-SYS-016](SYS.md#cap-sys-016)、[CAP-SYS-017](SYS.md#cap-sys-017)、[CAP-SYS-028](SYS.md#cap-sys-028)
- 差异 网页仅提供收件和决定入口，没有对应的提案提交控件。

## CAP-SYS-027

### 创建项目代码修复任务

业务操作 · 修改范围限授权项目，启动回执与完成结果分开。

提交修复说明，可指定员工。默认要求建议和待审差异，apply=true 时请求实际修改。返回任务编号和启动信息。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP project\_assignment · repair\_task\_create · brief、employee、apply、sourceText [windows/server/external-assistant/task-commands.mjs](<../../../windows/server/external-assistant/task-commands.mjs>)
- 业务 assign · 修复标记、执行配置和来源身份 [windows/server/external-assistant/task-commands.mjs](<../../../windows/server/external-assistant/task-commands.mjs>)
- 业务 createAssistantTask · 后台任务及派工来源 [windows/server/tasks/assistant-work.mjs](<../../../windows/server/tasks/assistant-work.mjs>)
- 相关能力 [CAP-SYS-028](SYS.md#cap-sys-028)、[CAP-SYS-026](SYS.md#cap-sys-026)
- 差异 网页没有对应的专用修复建单控件。

## CAP-SYS-028

### 查看修复任务结果和代码差异

业务操作

网页展开任务查看结果或错误。助手按修复任务编号读取状态、结果正文、修改请求标记和错误。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 对话详情 · 活动 / 展开关联后台任务 · details · GET /api/session/status-panel?section=tasks [ui-feishu/shared/features/status-panel/StatusPanel.tsx](<../../../ui-feishu/shared/features/status-panel/StatusPanel.tsx>)
- MCP project\_task · repair\_diff · task [windows/server/external-assistant/task-commands.mjs](<../../../windows/server/external-assistant/task-commands.mjs>)
- 业务 resolveTask · 项目内的修复任务 [windows/server/external-assistant/project-data.mjs](<../../../windows/server/external-assistant/project-data.mjs>)
- 业务 taskRows · 来源或执行线程关联的后台任务结果 [windows/server/status-panel/resources.mjs](<../../../windows/server/status-panel/resources.mjs>)
- 相关能力 [CAP-SYS-027](SYS.md#cap-sys-027)、[CAP-SYS-026](SYS.md#cap-sys-026)、[CAP-SYS-029](SYS.md#cap-sys-029)
- 差异 repair\_diff 只返回任务文本中的建议或差异，没有 revision 参数、独立代码比较和结构化检查结果。网页使用通用任务结果控件。

## CAP-SYS-029

### 查询项目分支和近期提交

业务操作

按项目读取当前分支与近期提交编号、日期和标题，缺少仓库时返回 repository=false。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP system\_view · repository\_get · limit 为 1 至 50 [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 registerSystemTools · 项目根目录的 Git 分支和提交记录 [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 相关能力 [CAP-SYS-026](SYS.md#cap-sys-026)、[CAP-SYS-028](SYS.md#cap-sys-028)
- 差异 网页未找到同一提交列表控件，工具不返回提交间差异。
- 差异 repository\_get 只读取分支和近期提交，未返回原对外助手操作清单要求的 PR 状态和检查结果。

## CAP-SYS-030

### 打开 Dot 工作简报（本阶段未展开）

业务操作

进入 Dot 查看工作简报。本阶段仅登记入口，内部操作暂缓展开。

- 需求 [docs/project-management/items/FEAT-028/item.md](<../../../docs/project-management/items/FEAT-028/item.md>)
- 网页 主导航 / Dot · section === dot · GET /api/dot/briefing [ui-feishu/src/FeishuApp.tsx](<../../../ui-feishu/src/FeishuApp.tsx>)
- MCP dot\_briefing · project、updatesOnly 可选 [windows/server/dot/tools.mjs](<../../../windows/server/dot/tools.mjs>)
- 业务 createDotRoutes · 简报请求 [windows/server/dot/routes.mjs](<../../../windows/server/dot/routes.mjs>)
- 业务 briefing · 可见项目的简报数据 [windows/server/dot/briefing.mjs](<../../../windows/server/dot/briefing.mjs>)
- 相关能力 [CAP-SYS-008](SYS.md#cap-sys-008)

## CAP-SYS-031

### 展开当前轮次的执行活动

业务操作 · 限已授权对话。

打开对话后展开执行状态栏查看步骤。展开只切换显示，助手按对话读取当前活动，空时返回空列表。

- 需求 [docs/project-management/items/FEAT-001/对话详情.md](<../../../docs/project-management/items/FEAT-001/%E5%AF%B9%E8%AF%9D%E8%AF%A6%E6%83%85.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 对话正文 / 执行状态栏 → 展开／收起 · setExpanded · GET /api/session [ui-feishu/shared/features/execution/components/ExecutionTimeline.tsx](<../../../ui-feishu/shared/features/execution/components/ExecutionTimeline.tsx>)
- MCP conv\_queue · activity\_list · thread [windows/server/external-assistant/conversation-tools.mjs](<../../../windows/server/external-assistant/conversation-tools.mjs>)
- 业务 createConversationHistoryRoutes · 加载会话时返回执行状态 [windows/server/conversations/routes/conversation-history-routes.mjs](<../../../windows/server/conversations/routes/conversation-history-routes.mjs>)
- 业务 getStatus · 按线程读取当前状态中的 activities [windows/server/execution/execution-tracker.mjs](<../../../windows/server/execution/execution-tracker.mjs>)
- 相关能力 [CAP-CONV-005](CONV.md#cap-conv-005)、[CAP-SYS-018](SYS.md#cap-sys-018)

## CAP-SYS-032

### 查看公网入口配置和连接进程状态

业务操作 · 限个人主项目。

读取公网主机名是否已配置，并检查记录的进程是否在运行。结果不代表公网地址可访问。

- 需求 [docs/project-management/items/FEAT-006/item.md](<../../../docs/project-management/items/FEAT-006/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP instance\_admin · ingress\_status [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 registerSystemTools · 检查 runtime/negus-tunnel.json 的 hostname 和 pid，返回 configured 和 running [windows/server/external-assistant/system-tools.mjs](<../../../windows/server/external-assistant/system-tools.mjs>)
- 业务 readJsonFile · 读取本实例的隧道状态文件 [windows/server/persistence/json-file.mjs](<../../../windows/server/persistence/json-file.mjs>)
- 相关能力 [CAP-SYS-001](SYS.md#cap-sys-001)
- 差异 网页没有同时查询这两项状态的控件和对应业务路由。

## CAP-SYS-033

### 查看和刷新钱包用量、余额与分组倍率

业务操作 · 助手仅可查询个人主项目。

打开钱包或点击刷新时查询一次，查看今日金额、请求数、Token、余额、历史用量、分组倍率和更新时间。

- 需求 [docs/project-management/items/FEAT-011/item.md](<../../../docs/project-management/items/FEAT-011/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 标题栏 / 钱包 → 刷新用量 · toggleDetails、onRefresh · GET /api/usage/fusheng?refresh=1 [ui-feishu/shared/features/usage-monitor/components/UsageSummaryControl.tsx](<../../../ui-feishu/shared/features/usage-monitor/components/UsageSummaryControl.tsx>)
- MCP instance\_admin · usage\_get · refresh 可选，true 时强制刷新 [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- 业务 createUsageRoutes · 将 refresh=1 转为 force [windows/server/usage-monitor/routes.mjs](<../../../windows/server/usage-monitor/routes.mjs>)
- 业务 read · 网页和助手共用 fushengUsage.read 读取用量快照 [windows/server/usage-monitor/fusheng-usage-service.mjs](<../../../windows/server/usage-monitor/fusheng-usage-service.mjs>)
- 相关能力 [CAP-CFG-020](CFG.md#cap-cfg-020)

## CAP-SYS-034

### 获取授权对象的站内链接

业务操作 · 仅限授权对象，任务须来自助手且有对话记录。访问者使用自己的 Negus 登录，链接不授予访问权限。

返回对话、群聊或任务对话的相对地址。不指定对象时返回首页，同时指定多个对象会报错。

- 需求 [docs/project-management/items/FEAT-001/从链接进入到最新内容.md](<../../../docs/project-management/items/FEAT-001/%E4%BB%8E%E9%93%BE%E6%8E%A5%E8%BF%9B%E5%85%A5%E5%88%B0%E6%9C%80%E6%96%B0%E5%86%85%E5%AE%B9.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP system\_view · share\_link · thread、room、task 至多选一 [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- 业务 externalTools · 校验对象归属和任务来源，返回 href [windows/server/external-assistant/tools.mjs](<../../../windows/server/external-assistant/tools.mjs>)
- 业务 chatUrl · 对话 /?thread=… [windows/server/conversations/links.mjs](<../../../windows/server/conversations/links.mjs>)
- 业务 groupUrl · 群聊 /?view=group&roomId=… [windows/server/conversations/links.mjs](<../../../windows/server/conversations/links.mjs>)
- 业务 taskChatUrl · 按任务运行线程或任务线程生成对话地址 [windows/server/conversations/links.mjs](<../../../windows/server/conversations/links.mjs>)
- 相关能力 [CAP-CONV-002](CONV.md#cap-conv-002)
- 差异 网页可打开目标地址，没有统一生成这三类站内链接的控件或接口。

## CAP-SYS-035

### 申请由本人对外发送

业务操作 · 仅本人决定并执行发送。审批通过只记录决定。

助手提交发送目标、版本和理由。本人在外部助手活动中批准或驳回，批准后由本人实际发送。

- 需求 [docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP approval · external\_send\_request · target、revision、reason、requestId [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 registerApprovals · 注册 external\_send 提案，不附自动执行计划 [windows/server/external-assistant/approval-tools.mjs](<../../../windows/server/external-assistant/approval-tools.mjs>)
- 业务 request · 按项目、申请身份和目标版本记录审批事件及指纹 [windows/server/external-assistant/approvals.mjs](<../../../windows/server/external-assistant/approvals.mjs>)
- 相关能力 [CAP-SYS-015](SYS.md#cap-sys-015)、[CAP-SYS-016](SYS.md#cap-sys-016)、[CAP-SYS-017](SYS.md#cap-sys-017)
- 差异 网页没有同名申请控件。收件和决定入口见 CAP-SYS-015、CAP-SYS-017，决定经 POST /api/external-assistant 提交。
