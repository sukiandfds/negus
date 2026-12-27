# UI 逐文件审计索引（2026-12-27）

- 审计范围：`ui-feishu/src`、`ui-feishu/shared` 共 268 个源码文件，加上 `ui-feishu` 根入口/配置与 `public` 清单/Service Worker，共 275 份报告。
- 排除：`node_modules`、`dist` 构建产物、`runtime` 抓取/日志、`validation` 历史验证截图与结果、二进制图标/图片、`pnpm-lock.yaml`、`tsconfig.tsbuildinfo`（生成物）。

分类：92 个 TSX、130 个 TS、47 个 CSS、其他 6 个。

## 报告清单

### `ui-feishu`

- [README.md](files/ui-feishu/README.md.md) — 前端配置/说明
- [index.html](files/ui-feishu/index.html.md) — 前端配置/说明
- [package.json](files/ui-feishu/package.json.md) — 前端配置/说明
- [tsconfig.json](files/ui-feishu/tsconfig.json.md) — 前端配置/说明
- [vite.config.ts](files/ui-feishu/vite.config.ts.md) — 前端配置/说明

### `ui-feishu/public`

- [manifest.webmanifest](files/ui-feishu/public/manifest.webmanifest.md) — 前端配置/说明
- [sw.js](files/ui-feishu/public/sw.js.md) — 前端配置/说明

### `ui-feishu/shared`

- [vite-env.d.ts](files/ui-feishu/shared/vite-env.d.ts.md) — 前端配置/说明

### `ui-feishu/shared/components`

- [Avatar.tsx](files/ui-feishu/shared/components/Avatar.tsx.md) — 共享 UI 组件
- [CodeBlock.module.css](files/ui-feishu/shared/components/CodeBlock.module.css.md) — 共享 UI 组件
- [CodeBlock.tsx](files/ui-feishu/shared/components/CodeBlock.tsx.md) — 共享 UI 组件
- [DiagramViewer.tsx](files/ui-feishu/shared/components/DiagramViewer.tsx.md) — 共享 UI 组件
- [DropdownMenu.tsx](files/ui-feishu/shared/components/DropdownMenu.tsx.md) — 共享 UI 组件
- [LazyPage.tsx](files/ui-feishu/shared/components/LazyPage.tsx.md) — 共享 UI 组件
- [MermaidBlock.tsx](files/ui-feishu/shared/components/MermaidBlock.tsx.md) — 共享 UI 组件
- [ModelInfoDialog.module.css](files/ui-feishu/shared/components/ModelInfoDialog.module.css.md) — 共享 UI 组件
- [ModelInfoDialog.tsx](files/ui-feishu/shared/components/ModelInfoDialog.tsx.md) — 共享 UI 组件
- [SecretField.module.css](files/ui-feishu/shared/components/SecretField.module.css.md) — 共享 UI 组件
- [SecretField.tsx](files/ui-feishu/shared/components/SecretField.tsx.md) — 共享 UI 组件
- [SmallTag.tsx](files/ui-feishu/shared/components/SmallTag.tsx.md) — 共享 UI 组件
- [morandi.css](files/ui-feishu/shared/components/morandi.css.md) — 共享 UI 组件

### `ui-feishu/shared/components/JumpToLatest`

- [JumpToLatest.module.css](files/ui-feishu/shared/components/JumpToLatest/JumpToLatest.module.css.md) — 共享 UI 组件
- [JumpToLatest.tsx](files/ui-feishu/shared/components/JumpToLatest/JumpToLatest.tsx.md) — 共享 UI 组件
- [useReturnToBottom.ts](files/ui-feishu/shared/components/JumpToLatest/useReturnToBottom.ts.md) — 共享 UI 组件

### `ui-feishu/shared/features/agent-sharing/components`

- [AgentMessageShareControl.module.css](files/ui-feishu/shared/features/agent-sharing/components/AgentMessageShareControl.module.css.md) — 员工消息被带到群聊
- [AgentMessageShareControl.tsx](files/ui-feishu/shared/features/agent-sharing/components/AgentMessageShareControl.tsx.md) — 员工消息被带到群聊

### `ui-feishu/shared/features/agent-sharing/navigation`

- [openAgentConversation.ts](files/ui-feishu/shared/features/agent-sharing/navigation/openAgentConversation.ts.md) — 员工消息被带到群聊

### `ui-feishu/shared/features/app-update/components`

- [AppUpdateNotice.module.css](files/ui-feishu/shared/features/app-update/components/AppUpdateNotice.module.css.md) — 网页版本更新、Service Worker 更新与空闲自动刷新
- [AppUpdateNotice.tsx](files/ui-feishu/shared/features/app-update/components/AppUpdateNotice.tsx.md) — 网页版本更新、Service Worker 更新与空闲自动刷新

### `ui-feishu/shared/features/app-update/data`

- [versionApi.ts](files/ui-feishu/shared/features/app-update/data/versionApi.ts.md) — 网页版本更新、Service Worker 更新与空闲自动刷新

### `ui-feishu/shared/features/app-update/hooks`

- [useAppUpdate.ts](files/ui-feishu/shared/features/app-update/hooks/useAppUpdate.ts.md) — 网页版本更新、Service Worker 更新与空闲自动刷新

### `ui-feishu/shared/features/attachments/components`

- [AttachmentDraft.module.css](files/ui-feishu/shared/features/attachments/components/AttachmentDraft.module.css.md) — 输入框附件选择、上传、预览与发送
- [AttachmentDraft.tsx](files/ui-feishu/shared/features/attachments/components/AttachmentDraft.tsx.md) — 输入框附件选择、上传、预览与发送

### `ui-feishu/shared/features/attachments/data`

- [attachmentApi.ts](files/ui-feishu/shared/features/attachments/data/attachmentApi.ts.md) — 输入框附件选择、上传、预览与发送
- [imageUpload.ts](files/ui-feishu/shared/features/attachments/data/imageUpload.ts.md) — 输入框附件选择、上传、预览与发送
- [sentImagePreviews.ts](files/ui-feishu/shared/features/attachments/data/sentImagePreviews.ts.md) — 输入框附件选择、上传、预览与发送

### `ui-feishu/shared/features/attachments/hooks`

- [useAttachmentDraft.ts](files/ui-feishu/shared/features/attachments/hooks/useAttachmentDraft.ts.md) — 输入框附件选择、上传、预览与发送

### `ui-feishu/shared/features/connections`

- [ConnectionsSettings.tsx](files/ui-feishu/shared/features/connections/ConnectionsSettings.tsx.md) — 账号连接设置（Cloudflare）

### `ui-feishu/shared/features/context-management/components`

- [ContextControl.module.css](files/ui-feishu/shared/features/context-management/components/ContextControl.module.css.md) — 上下文用量、压缩与自动压缩阈值
- [ContextControl.tsx](files/ui-feishu/shared/features/context-management/components/ContextControl.tsx.md) — 上下文用量、压缩与自动压缩阈值

### `ui-feishu/shared/features/context-management/data`

- [contextApi.ts](files/ui-feishu/shared/features/context-management/data/contextApi.ts.md) — 上下文用量、压缩与自动压缩阈值

### `ui-feishu/shared/features/context-management/hooks`

- [useContextManagement.ts](files/ui-feishu/shared/features/context-management/hooks/useContextManagement.ts.md) — 上下文用量、压缩与自动压缩阈值

### `ui-feishu/shared/features/context-management/model`

- [types.ts](files/ui-feishu/shared/features/context-management/model/types.ts.md) — 上下文用量、压缩与自动压缩阈值

### `ui-feishu/shared/features/conversation-sharing/components`

- [ShareConversationDialog.module.css](files/ui-feishu/shared/features/conversation-sharing/components/ShareConversationDialog.module.css.md) — 分享当前对话链接和二维码
- [ShareConversationDialog.tsx](files/ui-feishu/shared/features/conversation-sharing/components/ShareConversationDialog.tsx.md) — 分享当前对话链接和二维码

### `ui-feishu/shared/features/conversations/components`

- [ChatHeader.tsx](files/ui-feishu/shared/features/conversations/components/ChatHeader.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [ChatWorkspace.tsx](files/ui-feishu/shared/features/conversations/components/ChatWorkspace.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [ConversationActions.module.css](files/ui-feishu/shared/features/conversations/components/ConversationActions.module.css.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [ConversationActions.tsx](files/ui-feishu/shared/features/conversations/components/ConversationActions.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [ConversationComposer.module.css](files/ui-feishu/shared/features/conversations/components/ConversationComposer.module.css.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [ConversationComposer.tsx](files/ui-feishu/shared/features/conversations/components/ConversationComposer.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [ConversationDetails.tsx](files/ui-feishu/shared/features/conversations/components/ConversationDetails.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [ConversationView.module.css](files/ui-feishu/shared/features/conversations/components/ConversationView.module.css.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [ConversationView.tsx](files/ui-feishu/shared/features/conversations/components/ConversationView.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [ExternalWorkResult.tsx](files/ui-feishu/shared/features/conversations/components/ExternalWorkResult.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [FollowUpQueue.module.css](files/ui-feishu/shared/features/conversations/components/FollowUpQueue.module.css.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [FollowUpQueue.tsx](files/ui-feishu/shared/features/conversations/components/FollowUpQueue.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [ForwardMessageDialog.tsx](files/ui-feishu/shared/features/conversations/components/ForwardMessageDialog.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [MessageActions.module.css](files/ui-feishu/shared/features/conversations/components/MessageActions.module.css.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [MessageActions.tsx](files/ui-feishu/shared/features/conversations/components/MessageActions.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [MessageEditingBar.tsx](files/ui-feishu/shared/features/conversations/components/MessageEditingBar.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [MessageInput.tsx](files/ui-feishu/shared/features/conversations/components/MessageInput.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [MessageSelectionBar.tsx](files/ui-feishu/shared/features/conversations/components/MessageSelectionBar.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [OccupationNotice.tsx](files/ui-feishu/shared/features/conversations/components/OccupationNotice.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [ProviderSwitchDialog.tsx](files/ui-feishu/shared/features/conversations/components/ProviderSwitchDialog.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [QuoteDraft.module.css](files/ui-feishu/shared/features/conversations/components/QuoteDraft.module.css.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [QuoteDraft.tsx](files/ui-feishu/shared/features/conversations/components/QuoteDraft.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [SecretInputDialog.tsx](files/ui-feishu/shared/features/conversations/components/SecretInputDialog.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [SlashCommandMenu.module.css](files/ui-feishu/shared/features/conversations/components/SlashCommandMenu.module.css.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [SlashCommandMenu.tsx](files/ui-feishu/shared/features/conversations/components/SlashCommandMenu.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [UserInputDialog.module.css](files/ui-feishu/shared/features/conversations/components/UserInputDialog.module.css.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [UserInputDialog.tsx](files/ui-feishu/shared/features/conversations/components/UserInputDialog.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [WorkspaceActions.tsx](files/ui-feishu/shared/features/conversations/components/WorkspaceActions.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [toolOptions.ts](files/ui-feishu/shared/features/conversations/components/toolOptions.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [useCommandMenu.tsx](files/ui-feishu/shared/features/conversations/components/useCommandMenu.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作

### `ui-feishu/shared/features/conversations/data`

- [conversationApi.ts](files/ui-feishu/shared/features/conversations/data/conversationApi.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [conversationSnapshot.ts](files/ui-feishu/shared/features/conversations/data/conversationSnapshot.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [followUpQueueApi.ts](files/ui-feishu/shared/features/conversations/data/followUpQueueApi.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作

### `ui-feishu/shared/features/conversations/hooks`

- [useConversationCatalog.ts](files/ui-feishu/shared/features/conversations/hooks/useConversationCatalog.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [useConversationDelivery.ts](files/ui-feishu/shared/features/conversations/hooks/useConversationDelivery.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [useConversationDrafts.ts](files/ui-feishu/shared/features/conversations/hooks/useConversationDrafts.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [useConversationLocationSync.ts](files/ui-feishu/shared/features/conversations/hooks/useConversationLocationSync.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [useConversationModel.ts](files/ui-feishu/shared/features/conversations/hooks/useConversationModel.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [useConversationSession.ts](files/ui-feishu/shared/features/conversations/hooks/useConversationSession.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [useFollowUpQueue.ts](files/ui-feishu/shared/features/conversations/hooks/useFollowUpQueue.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [useMessageLocation.ts](files/ui-feishu/shared/features/conversations/hooks/useMessageLocation.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [useProjectConversations.ts](files/ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [useThreadResidency.ts](files/ui-feishu/shared/features/conversations/hooks/useThreadResidency.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作

### `ui-feishu/shared/features/conversations/model`

- [chatRoute.ts](files/ui-feishu/shared/features/conversations/model/chatRoute.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [followUpQueue.ts](files/ui-feishu/shared/features/conversations/model/followUpQueue.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [pendingThread.ts](files/ui-feishu/shared/features/conversations/model/pendingThread.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [providerSwitch.ts](files/ui-feishu/shared/features/conversations/model/providerSwitch.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [providerSwitchText.d.ts](files/ui-feishu/shared/features/conversations/model/providerSwitchText.d.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [taskNotice.ts](files/ui-feishu/shared/features/conversations/model/taskNotice.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [types.ts](files/ui-feishu/shared/features/conversations/model/types.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作

### `ui-feishu/shared/features/conversations/realtime`

- [latencyReceipts.ts](files/ui-feishu/shared/features/conversations/realtime/latencyReceipts.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [useConversationEvents.ts](files/ui-feishu/shared/features/conversations/realtime/useConversationEvents.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作

### `ui-feishu/shared/features/conversations/rendering`

- [ContentRenderer.module.css](files/ui-feishu/shared/features/conversations/rendering/ContentRenderer.module.css.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [ContentRenderer.tsx](files/ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [RenderedImage.tsx](files/ui-feishu/shared/features/conversations/rendering/RenderedImage.tsx.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [heartbeatMessage.ts](files/ui-feishu/shared/features/conversations/rendering/heartbeatMessage.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [usePreviewUrls.ts](files/ui-feishu/shared/features/conversations/rendering/usePreviewUrls.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作

### `ui-feishu/shared/features/conversations/state`

- [conversationMerge.ts](files/ui-feishu/shared/features/conversations/state/conversationMerge.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [conversationStore.ts](files/ui-feishu/shared/features/conversations/state/conversationStore.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [executionHandoff.ts](files/ui-feishu/shared/features/conversations/state/executionHandoff.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [executionOrder.ts](files/ui-feishu/shared/features/conversations/state/executionOrder.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [forwardMessages.ts](files/ui-feishu/shared/features/conversations/state/forwardMessages.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [historyMerge.ts](files/ui-feishu/shared/features/conversations/state/historyMerge.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [initialConversation.ts](files/ui-feishu/shared/features/conversations/state/initialConversation.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [liveTranscript.ts](files/ui-feishu/shared/features/conversations/state/liveTranscript.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作
- [optimisticMessage.ts](files/ui-feishu/shared/features/conversations/state/optimisticMessage.ts.md) — 单聊对话的读取、渲染、输入、发送、队列与操作

### `ui-feishu/shared/features/desktop`

- [AutomationsWidget.module.css](files/ui-feishu/shared/features/desktop/AutomationsWidget.module.css.md) — 工作台桌面、任务/定时任务/时钟组件及布局编辑
- [AutomationsWidget.tsx](files/ui-feishu/shared/features/desktop/AutomationsWidget.tsx.md) — 工作台桌面、任务/定时任务/时钟组件及布局编辑
- [CurrentTasksWidget.module.css](files/ui-feishu/shared/features/desktop/CurrentTasksWidget.module.css.md) — 工作台桌面、任务/定时任务/时钟组件及布局编辑
- [CurrentTasksWidget.tsx](files/ui-feishu/shared/features/desktop/CurrentTasksWidget.tsx.md) — 工作台桌面、任务/定时任务/时钟组件及布局编辑
- [EditableDesktop.module.css](files/ui-feishu/shared/features/desktop/EditableDesktop.module.css.md) — 工作台桌面、任务/定时任务/时钟组件及布局编辑
- [EditableDesktop.tsx](files/ui-feishu/shared/features/desktop/EditableDesktop.tsx.md) — 工作台桌面、任务/定时任务/时钟组件及布局编辑
- [LiveClock.module.css](files/ui-feishu/shared/features/desktop/LiveClock.module.css.md) — 工作台桌面、任务/定时任务/时钟组件及布局编辑
- [LiveClock.tsx](files/ui-feishu/shared/features/desktop/LiveClock.tsx.md) — 工作台桌面、任务/定时任务/时钟组件及布局编辑
- [WorkspacePanel.tsx](files/ui-feishu/shared/features/desktop/WorkspacePanel.tsx.md) — 工作台桌面、任务/定时任务/时钟组件及布局编辑
- [desktopShapes.ts](files/ui-feishu/shared/features/desktop/desktopShapes.ts.md) — 工作台桌面、任务/定时任务/时钟组件及布局编辑
- [useCurrentTasks.ts](files/ui-feishu/shared/features/desktop/useCurrentTasks.ts.md) — 工作台桌面、任务/定时任务/时钟组件及布局编辑
- [useDesktopWorkspace.ts](files/ui-feishu/shared/features/desktop/useDesktopWorkspace.ts.md) — 工作台桌面、任务/定时任务/时钟组件及布局编辑
- [useWorkspacePreference.ts](files/ui-feishu/shared/features/desktop/useWorkspacePreference.ts.md) — 工作台桌面、任务/定时任务/时钟组件及布局编辑

### `ui-feishu/shared/features/device`

- [SystemPanel.tsx](files/ui-feishu/shared/features/device/SystemPanel.tsx.md) — 设备连接状态

### `ui-feishu/shared/features/device/components`

- [DeviceStatus.module.css](files/ui-feishu/shared/features/device/components/DeviceStatus.module.css.md) — 设备连接状态
- [DeviceStatus.tsx](files/ui-feishu/shared/features/device/components/DeviceStatus.tsx.md) — 设备连接状态

### `ui-feishu/shared/features/device/data`

- [deviceApi.ts](files/ui-feishu/shared/features/device/data/deviceApi.ts.md) — 设备连接状态

### `ui-feishu/shared/features/device/hooks`

- [useDeviceInfo.ts](files/ui-feishu/shared/features/device/hooks/useDeviceInfo.ts.md) — 设备连接状态

### `ui-feishu/shared/features/device/model`

- [types.ts](files/ui-feishu/shared/features/device/model/types.ts.md) — 设备连接状态

### `ui-feishu/shared/features/employee-capabilities/components`

- [EmployeeCapabilityPanel.module.css](files/ui-feishu/shared/features/employee-capabilities/components/EmployeeCapabilityPanel.module.css.md) — 员工运行时能力与身份
- [EmployeeCapabilityPanel.tsx](files/ui-feishu/shared/features/employee-capabilities/components/EmployeeCapabilityPanel.tsx.md) — 员工运行时能力与身份

### `ui-feishu/shared/features/employee-capabilities/data`

- [employeeCapabilityApi.ts](files/ui-feishu/shared/features/employee-capabilities/data/employeeCapabilityApi.ts.md) — 员工运行时能力与身份

### `ui-feishu/shared/features/employee-capabilities/hooks`

- [useEmployeeCapability.ts](files/ui-feishu/shared/features/employee-capabilities/hooks/useEmployeeCapability.ts.md) — 员工运行时能力与身份

### `ui-feishu/shared/features/employee-capabilities/model`

- [types.ts](files/ui-feishu/shared/features/employee-capabilities/model/types.ts.md) — 员工运行时能力与身份

### `ui-feishu/shared/features/employee-growth/components`

- [EmployeeGrowthPanel.module.css](files/ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.module.css.md) — 员工成长事实与提案
- [EmployeeGrowthPanel.tsx](files/ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.tsx.md) — 员工成长事实与提案

### `ui-feishu/shared/features/employee-growth/data`

- [employeeGrowthApi.ts](files/ui-feishu/shared/features/employee-growth/data/employeeGrowthApi.ts.md) — 员工成长事实与提案

### `ui-feishu/shared/features/employee-growth/hooks`

- [useEmployeeGrowth.ts](files/ui-feishu/shared/features/employee-growth/hooks/useEmployeeGrowth.ts.md) — 员工成长事实与提案

### `ui-feishu/shared/features/employee-growth/model`

- [types.ts](files/ui-feishu/shared/features/employee-growth/model/types.ts.md) — 员工成长事实与提案

### `ui-feishu/shared/features/execution/components`

- [ExecutionTimeline.module.css](files/ui-feishu/shared/features/execution/components/ExecutionTimeline.module.css.md) — 消息发送与执行状态/时间线
- [ExecutionTimeline.tsx](files/ui-feishu/shared/features/execution/components/ExecutionTimeline.tsx.md) — 消息发送与执行状态/时间线

### `ui-feishu/shared/features/execution/data`

- [executionApi.ts](files/ui-feishu/shared/features/execution/data/executionApi.ts.md) — 消息发送与执行状态/时间线

### `ui-feishu/shared/features/execution/hooks`

- [useCodexExecution.ts](files/ui-feishu/shared/features/execution/hooks/useCodexExecution.ts.md) — 消息发送与执行状态/时间线

### `ui-feishu/shared/features/execution/model`

- [notices.d.ts](files/ui-feishu/shared/features/execution/model/notices.d.ts.md) — 消息发送与执行状态/时间线
- [types.ts](files/ui-feishu/shared/features/execution/model/types.ts.md) — 消息发送与执行状态/时间线

### `ui-feishu/shared/features/external-assistant`

- [ExternalAssistant.tsx](files/ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx.md) — 外部助手活动设置

### `ui-feishu/shared/features/goals/components`

- [GoalConfirmation.module.css](files/ui-feishu/shared/features/goals/components/GoalConfirmation.module.css.md) — 对话目标的读取、编辑和状态切换
- [GoalConfirmation.tsx](files/ui-feishu/shared/features/goals/components/GoalConfirmation.tsx.md) — 对话目标的读取、编辑和状态切换
- [GoalControl.module.css](files/ui-feishu/shared/features/goals/components/GoalControl.module.css.md) — 对话目标的读取、编辑和状态切换
- [GoalControl.tsx](files/ui-feishu/shared/features/goals/components/GoalControl.tsx.md) — 对话目标的读取、编辑和状态切换
- [GoalObjectiveEditor.tsx](files/ui-feishu/shared/features/goals/components/GoalObjectiveEditor.tsx.md) — 对话目标的读取、编辑和状态切换

### `ui-feishu/shared/features/goals/data`

- [goalApi.ts](files/ui-feishu/shared/features/goals/data/goalApi.ts.md) — 对话目标的读取、编辑和状态切换

### `ui-feishu/shared/features/goals/hooks`

- [useThreadGoal.ts](files/ui-feishu/shared/features/goals/hooks/useThreadGoal.ts.md) — 对话目标的读取、编辑和状态切换

### `ui-feishu/shared/features/goals/model`

- [capability.ts](files/ui-feishu/shared/features/goals/model/capability.ts.md) — 对话目标的读取、编辑和状态切换
- [completedGoal.ts](files/ui-feishu/shared/features/goals/model/completedGoal.ts.md) — 对话目标的读取、编辑和状态切换
- [types.ts](files/ui-feishu/shared/features/goals/model/types.ts.md) — 对话目标的读取、编辑和状态切换

### `ui-feishu/shared/features/group-chat/components`

- [CreateGroupDialog.tsx](files/ui-feishu/shared/features/group-chat/components/CreateGroupDialog.tsx.md) — 群聊快照、消息、成员、发送、编辑与转发
- [GroupComposer.module.css](files/ui-feishu/shared/features/group-chat/components/GroupComposer.module.css.md) — 群聊快照、消息、成员、发送、编辑与转发
- [GroupComposer.tsx](files/ui-feishu/shared/features/group-chat/components/GroupComposer.tsx.md) — 群聊快照、消息、成员、发送、编辑与转发
- [GroupWorkspace.tsx](files/ui-feishu/shared/features/group-chat/components/GroupWorkspace.tsx.md) — 群聊快照、消息、成员、发送、编辑与转发
- [MessageTimeline.module.css](files/ui-feishu/shared/features/group-chat/components/MessageTimeline.module.css.md) — 群聊快照、消息、成员、发送、编辑与转发
- [MessageTimeline.tsx](files/ui-feishu/shared/features/group-chat/components/MessageTimeline.tsx.md) — 群聊快照、消息、成员、发送、编辑与转发

### `ui-feishu/shared/features/group-chat/data`

- [groupApi.ts](files/ui-feishu/shared/features/group-chat/data/groupApi.ts.md) — 群聊快照、消息、成员、发送、编辑与转发
- [groupMemberStorage.ts](files/ui-feishu/shared/features/group-chat/data/groupMemberStorage.ts.md) — 群聊快照、消息、成员、发送、编辑与转发
- [groupMessageState.ts](files/ui-feishu/shared/features/group-chat/data/groupMessageState.ts.md) — 群聊快照、消息、成员、发送、编辑与转发
- [groupReads.ts](files/ui-feishu/shared/features/group-chat/data/groupReads.ts.md) — 群聊快照、消息、成员、发送、编辑与转发
- [groupSnapshot.ts](files/ui-feishu/shared/features/group-chat/data/groupSnapshot.ts.md) — 群聊快照、消息、成员、发送、编辑与转发

### `ui-feishu/shared/features/group-chat/hooks`

- [useGroupChats.ts](files/ui-feishu/shared/features/group-chat/hooks/useGroupChats.ts.md) — 群聊快照、消息、成员、发送、编辑与转发
- [useGroupRoom.ts](files/ui-feishu/shared/features/group-chat/hooks/useGroupRoom.ts.md) — 群聊快照、消息、成员、发送、编辑与转发

### `ui-feishu/shared/features/group-chat/model`

- [sendReceipt.ts](files/ui-feishu/shared/features/group-chat/model/sendReceipt.ts.md) — 群聊快照、消息、成员、发送、编辑与转发
- [types.ts](files/ui-feishu/shared/features/group-chat/model/types.ts.md) — 群聊快照、消息、成员、发送、编辑与转发

### `ui-feishu/shared/features/group-chat/realtime`

- [useGroupEvents.ts](files/ui-feishu/shared/features/group-chat/realtime/useGroupEvents.ts.md) — 群聊快照、消息、成员、发送、编辑与转发

### `ui-feishu/shared/features/image-generation`

- [ImageSettings.tsx](files/ui-feishu/shared/features/image-generation/ImageSettings.tsx.md) — 图片生成渠道配置
- [SettingsFields.tsx](files/ui-feishu/shared/features/image-generation/SettingsFields.tsx.md) — 图片生成渠道配置
- [settingsTypes.ts](files/ui-feishu/shared/features/image-generation/settingsTypes.ts.md) — 图片生成渠道配置

### `ui-feishu/shared/features/intelligence-efficiency/components`

- [IntelligenceEfficiencyControl.module.css](files/ui-feishu/shared/features/intelligence-efficiency/components/IntelligenceEfficiencyControl.module.css.md) — 模型智力效率比较
- [IntelligenceEfficiencyControl.tsx](files/ui-feishu/shared/features/intelligence-efficiency/components/IntelligenceEfficiencyControl.tsx.md) — 模型智力效率比较

### `ui-feishu/shared/features/intelligence-efficiency/model`

- [types.ts](files/ui-feishu/shared/features/intelligence-efficiency/model/types.ts.md) — 模型智力效率比较

### `ui-feishu/shared/features/models/components`

- [ChannelManager.module.css](files/ui-feishu/shared/features/models/components/ChannelManager.module.css.md) — 模型目录、渠道、默认模型与推理强度
- [ChannelManager.tsx](files/ui-feishu/shared/features/models/components/ChannelManager.tsx.md) — 模型目录、渠道、默认模型与推理强度
- [ModelCatalogFeedback.tsx](files/ui-feishu/shared/features/models/components/ModelCatalogFeedback.tsx.md) — 模型目录、渠道、默认模型与推理强度
- [ModelSelect.module.css](files/ui-feishu/shared/features/models/components/ModelSelect.module.css.md) — 模型目录、渠道、默认模型与推理强度
- [ModelSelect.tsx](files/ui-feishu/shared/features/models/components/ModelSelect.tsx.md) — 模型目录、渠道、默认模型与推理强度
- [ModelSettingsControl.tsx](files/ui-feishu/shared/features/models/components/ModelSettingsControl.tsx.md) — 模型目录、渠道、默认模型与推理强度
- [ReasoningEffortSelect.tsx](files/ui-feishu/shared/features/models/components/ReasoningEffortSelect.tsx.md) — 模型目录、渠道、默认模型与推理强度

### `ui-feishu/shared/features/models/data`

- [modelApi.ts](files/ui-feishu/shared/features/models/data/modelApi.ts.md) — 模型目录、渠道、默认模型与推理强度
- [modelCatalogCache.ts](files/ui-feishu/shared/features/models/data/modelCatalogCache.ts.md) — 模型目录、渠道、默认模型与推理强度
- [modelCatalogRefresh.ts](files/ui-feishu/shared/features/models/data/modelCatalogRefresh.ts.md) — 模型目录、渠道、默认模型与推理强度

### `ui-feishu/shared/features/models/hooks`

- [useChannelCatalog.ts](files/ui-feishu/shared/features/models/hooks/useChannelCatalog.ts.md) — 模型目录、渠道、默认模型与推理强度
- [useModels.ts](files/ui-feishu/shared/features/models/hooks/useModels.ts.md) — 模型目录、渠道、默认模型与推理强度

### `ui-feishu/shared/features/models/model`

- [modelDefaults.ts](files/ui-feishu/shared/features/models/model/modelDefaults.ts.md) — 模型目录、渠道、默认模型与推理强度
- [modelDisplayName.ts](files/ui-feishu/shared/features/models/model/modelDisplayName.ts.md) — 模型目录、渠道、默认模型与推理强度
- [reasoningEffortLabels.ts](files/ui-feishu/shared/features/models/model/reasoningEffortLabels.ts.md) — 模型目录、渠道、默认模型与推理强度
- [types.ts](files/ui-feishu/shared/features/models/model/types.ts.md) — 模型目录、渠道、默认模型与推理强度

### `ui-feishu/shared/features/native-codex`

- [NativeCodexSettings.tsx](files/ui-feishu/shared/features/native-codex/NativeCodexSettings.tsx.md) — 原生 Codex 设置

### `ui-feishu/shared/features/project-directory/components`

- [ArchiveRangeDialog.tsx](files/ui-feishu/shared/features/project-directory/components/ArchiveRangeDialog.tsx.md) — 消息列表目录、分类手势、当前任务快照
- [ConversationList.tsx](files/ui-feishu/shared/features/project-directory/components/ConversationList.tsx.md) — 消息列表目录、分类手势、当前任务快照
- [ConversationOrigin.tsx](files/ui-feishu/shared/features/project-directory/components/ConversationOrigin.tsx.md) — 消息列表目录、分类手势、当前任务快照
- [ConversationRows.tsx](files/ui-feishu/shared/features/project-directory/components/ConversationRows.tsx.md) — 消息列表目录、分类手势、当前任务快照
- [ProjectStatusBadge.module.css](files/ui-feishu/shared/features/project-directory/components/ProjectStatusBadge.module.css.md) — 消息列表目录、分类手势、当前任务快照
- [ProjectStatusBadge.tsx](files/ui-feishu/shared/features/project-directory/components/ProjectStatusBadge.tsx.md) — 消息列表目录、分类手势、当前任务快照

### `ui-feishu/shared/features/project-directory/data`

- [conversationPins.ts](files/ui-feishu/shared/features/project-directory/data/conversationPins.ts.md) — 消息列表目录、分类手势、当前任务快照
- [projectDirectoryApi.ts](files/ui-feishu/shared/features/project-directory/data/projectDirectoryApi.ts.md) — 消息列表目录、分类手势、当前任务快照

### `ui-feishu/shared/features/project-directory/hooks`

- [useConversationRoster.ts](files/ui-feishu/shared/features/project-directory/hooks/useConversationRoster.ts.md) — 消息列表目录、分类手势、当前任务快照
- [useFilterSwipe.ts](files/ui-feishu/shared/features/project-directory/hooks/useFilterSwipe.ts.md) — 消息列表目录、分类手势、当前任务快照
- [usePageSnapshot.ts](files/ui-feishu/shared/features/project-directory/hooks/usePageSnapshot.ts.md) — 消息列表目录、分类手势、当前任务快照
- [usePinnedConversations.ts](files/ui-feishu/shared/features/project-directory/hooks/usePinnedConversations.ts.md) — 消息列表目录、分类手势、当前任务快照
- [useProjectDirectory.ts](files/ui-feishu/shared/features/project-directory/hooks/useProjectDirectory.ts.md) — 消息列表目录、分类手势、当前任务快照

### `ui-feishu/shared/features/project-directory/model`

- [conversationDirectory.ts](files/ui-feishu/shared/features/project-directory/model/conversationDirectory.ts.md) — 消息列表目录、分类手势、当前任务快照
- [presentation.ts](files/ui-feishu/shared/features/project-directory/model/presentation.ts.md) — 消息列表目录、分类手势、当前任务快照
- [types.ts](files/ui-feishu/shared/features/project-directory/model/types.ts.md) — 消息列表目录、分类手势、当前任务快照
- [workspaceTypes.ts](files/ui-feishu/shared/features/project-directory/model/workspaceTypes.ts.md) — 消息列表目录、分类手势、当前任务快照

### `ui-feishu/shared/features/project-entries`

- [EntryDetailPanel.tsx](files/ui-feishu/shared/features/project-entries/EntryDetailPanel.tsx.md) — 项目条目的列表/详情/更新日志展示
- [EntrySummaryRow.tsx](files/ui-feishu/shared/features/project-entries/EntrySummaryRow.tsx.md) — 项目条目的列表/详情/更新日志展示
- [ProjectPage.module.css](files/ui-feishu/shared/features/project-entries/ProjectPage.module.css.md) — 项目条目的列表/详情/更新日志展示
- [UpdateLogPanel.tsx](files/ui-feishu/shared/features/project-entries/UpdateLogPanel.tsx.md) — 项目条目的列表/详情/更新日志展示
- [types.ts](files/ui-feishu/shared/features/project-entries/types.ts.md) — 项目条目的列表/详情/更新日志展示

### `ui-feishu/shared/features/project-management`

- [ProjectManagementApp.tsx](files/ui-feishu/shared/features/project-management/ProjectManagementApp.tsx.md) — 项目管理页面、草稿和项目记忆

### `ui-feishu/shared/features/project-management/components`

- [ProjectMemoryPanel.tsx](files/ui-feishu/shared/features/project-management/components/ProjectMemoryPanel.tsx.md) — 项目管理页面、草稿和项目记忆

### `ui-feishu/shared/features/project-management/data`

- [projectManagementApi.ts](files/ui-feishu/shared/features/project-management/data/projectManagementApi.ts.md) — 项目管理页面、草稿和项目记忆

### `ui-feishu/shared/features/project-management/model`

- [types.ts](files/ui-feishu/shared/features/project-management/model/types.ts.md) — 项目管理页面、草稿和项目记忆

### `ui-feishu/shared/features/project-progress`

- [ProjectProgressApp.tsx](files/ui-feishu/shared/features/project-progress/ProjectProgressApp.tsx.md) — 项目进度页面

### `ui-feishu/shared/features/project-progress/data`

- [progressApi.ts](files/ui-feishu/shared/features/project-progress/data/progressApi.ts.md) — 项目进度页面

### `ui-feishu/shared/features/project-status`

- [ModelCheckDialog.tsx](files/ui-feishu/shared/features/project-status/ModelCheckDialog.tsx.md) — 项目状态浮层和模型可用性检查
- [ProjectStatusControl.module.css](files/ui-feishu/shared/features/project-status/ProjectStatusControl.module.css.md) — 项目状态浮层和模型可用性检查
- [ProjectStatusControl.tsx](files/ui-feishu/shared/features/project-status/ProjectStatusControl.tsx.md) — 项目状态浮层和模型可用性检查

### `ui-feishu/shared/features/settings`

- [SettingsPage.module.css](files/ui-feishu/shared/features/settings/SettingsPage.module.css.md) — 设置导航和外观主题
- [SettingsPage.tsx](files/ui-feishu/shared/features/settings/SettingsPage.tsx.md) — 设置导航和外观主题
- [ThemeChoices.tsx](files/ui-feishu/shared/features/settings/ThemeChoices.tsx.md) — 设置导航和外观主题

### `ui-feishu/shared/features/status-panel`

- [ActivitySteps.tsx](files/ui-feishu/shared/features/status-panel/ActivitySteps.tsx.md) — 对话详情、活动、话题记录和目标
- [StatusPanel.tsx](files/ui-feishu/shared/features/status-panel/StatusPanel.tsx.md) — 对话详情、活动、话题记录和目标
- [TopicDetails.tsx](files/ui-feishu/shared/features/status-panel/TopicDetails.tsx.md) — 对话详情、活动、话题记录和目标
- [WorkOutputs.tsx](files/ui-feishu/shared/features/status-panel/WorkOutputs.tsx.md) — 对话详情、活动、话题记录和目标
- [panel.css](files/ui-feishu/shared/features/status-panel/panel.css.md) — 对话详情、活动、话题记录和目标
- [panelCache.ts](files/ui-feishu/shared/features/status-panel/panelCache.ts.md) — 对话详情、活动、话题记录和目标

### `ui-feishu/shared/features/status-panel/focus`

- [FocusActivity.tsx](files/ui-feishu/shared/features/status-panel/focus/FocusActivity.tsx.md) — 对话详情、活动、话题记录和目标
- [FocusControl.tsx](files/ui-feishu/shared/features/status-panel/focus/FocusControl.tsx.md) — 对话详情、活动、话题记录和目标
- [focus.css](files/ui-feishu/shared/features/status-panel/focus/focus.css.md) — 对话详情、活动、话题记录和目标
- [useFocus.ts](files/ui-feishu/shared/features/status-panel/focus/useFocus.ts.md) — 对话详情、活动、话题记录和目标

### `ui-feishu/shared/features/usage-monitor/components`

- [UsageSummaryControl.module.css](files/ui-feishu/shared/features/usage-monitor/components/UsageSummaryControl.module.css.md) — 模型用量摘要和凭据入口
- [UsageSummaryControl.tsx](files/ui-feishu/shared/features/usage-monitor/components/UsageSummaryControl.tsx.md) — 模型用量摘要和凭据入口

### `ui-feishu/shared/features/usage-monitor/data`

- [usageApi.ts](files/ui-feishu/shared/features/usage-monitor/data/usageApi.ts.md) — 模型用量摘要和凭据入口

### `ui-feishu/shared/features/usage-monitor/hooks`

- [useUsageMonitor.ts](files/ui-feishu/shared/features/usage-monitor/hooks/useUsageMonitor.ts.md) — 模型用量摘要和凭据入口

### `ui-feishu/shared/features/usage-monitor/model`

- [types.ts](files/ui-feishu/shared/features/usage-monitor/model/types.ts.md) — 模型用量摘要和凭据入口

### `ui-feishu/shared/pwa`

- [registerServiceWorker.ts](files/ui-feishu/shared/pwa/registerServiceWorker.ts.md) — PWA 更新与离线

### `ui-feishu/shared/shared/api`

- [clipboard.ts](files/ui-feishu/shared/shared/api/clipboard.ts.md) — 通用前端基础设施
- [conversationScope.ts](files/ui-feishu/shared/shared/api/conversationScope.ts.md) — 通用前端基础设施
- [http.ts](files/ui-feishu/shared/shared/api/http.ts.md) — 通用前端基础设施
- [occupation.ts](files/ui-feishu/shared/shared/api/occupation.ts.md) — 通用前端基础设施
- [projectEvents.ts](files/ui-feishu/shared/shared/api/projectEvents.ts.md) — 通用前端基础设施
- [recordUse.ts](files/ui-feishu/shared/shared/api/recordUse.ts.md) — 通用前端基础设施

### `ui-feishu/shared/shared/format`

- [dateTime.ts](files/ui-feishu/shared/shared/format/dateTime.ts.md) — 通用前端基础设施
- [fileSize.ts](files/ui-feishu/shared/shared/format/fileSize.ts.md) — 通用前端基础设施
- [text.ts](files/ui-feishu/shared/shared/format/text.ts.md) — 通用前端基础设施

### `ui-feishu/shared/shared/hooks`

- [useDismissibleLayer.ts](files/ui-feishu/shared/shared/hooks/useDismissibleLayer.ts.md) — 通用前端基础设施
- [useEdgeBounce.ts](files/ui-feishu/shared/shared/hooks/useEdgeBounce.ts.md) — 通用前端基础设施
- [useMotion.ts](files/ui-feishu/shared/shared/hooks/useMotion.ts.md) — 通用前端基础设施
- [useOpenDialog.ts](files/ui-feishu/shared/shared/hooks/useOpenDialog.ts.md) — 通用前端基础设施

### `ui-feishu/shared/shared/id`

- [clientId.ts](files/ui-feishu/shared/shared/id/clientId.ts.md) — 通用前端基础设施

### `ui-feishu/shared/shared/model`

- [media.ts](files/ui-feishu/shared/shared/model/media.ts.md) — 通用前端基础设施
- [realtime.ts](files/ui-feishu/shared/shared/model/realtime.ts.md) — 通用前端基础设施

### `ui-feishu/shared/shared/state`

- [cacheContent.ts](files/ui-feishu/shared/shared/state/cacheContent.ts.md) — 通用前端基础设施
- [localCache.ts](files/ui-feishu/shared/shared/state/localCache.ts.md) — 通用前端基础设施
- [storage.ts](files/ui-feishu/shared/shared/state/storage.ts.md) — 通用前端基础设施

### `ui-feishu/shared/styles`

- [controls.css](files/ui-feishu/shared/styles/controls.css.md) — 主题与共享样式
- [global.css](files/ui-feishu/shared/styles/global.css.md) — 主题与共享样式
- [motion.css](files/ui-feishu/shared/styles/motion.css.md) — 主题与共享样式
- [tokens.css](files/ui-feishu/shared/styles/tokens.css.md) — 主题与共享样式

### `ui-feishu/src`

- [AppRail.tsx](files/ui-feishu/src/AppRail.tsx.md) — 应用入口与主壳层
- [FeishuApp.tsx](files/ui-feishu/src/FeishuApp.tsx.md) — 应用入口与主壳层
- [main.tsx](files/ui-feishu/src/main.tsx.md) — 应用入口与主壳层
- [plugins.tsx](files/ui-feishu/src/plugins.tsx.md) — 应用入口与主壳层
- [rail.css](files/ui-feishu/src/rail.css.md) — 应用入口与主壳层
- [style.css](files/ui-feishu/src/style.css.md) — 应用入口与主壳层
