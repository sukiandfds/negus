# 图片、附件与成果（MEDIA）

由 validate.mjs 生成，请修改 [领域目录](../catalog/MEDIA.json)。

| 编号 | 操作 | 别名 | 网页入口 | MCP |
| --- | --- | --- | --- | --- |
| [CAP-MEDIA-001](#cap-media-001) | 选择、粘贴和上传附件 |  | 单聊和群聊 / 附件按钮 → 选择文件<br>对话输入框 / 粘贴文件<br>群聊输入框 / 添加附件 | media\_file · file\_upload |
| [CAP-MEDIA-002](#cap-media-002) | 移除草稿附件、取消上传和选择附带原图 |  | 附件预览区 / 移除附件、取消上传、勾选“原图” |  |
| [CAP-MEDIA-003](#cap-media-003) | 向对话发送附件或加入等候队列 |  | 对话输入框 / 发送或插入发送<br>对话输入框 / 加入等候队列 | conv\_delivery · message\_submit<br>conv\_delivery · employee\_message<br>conv\_delivery · queue\_add |
| [CAP-MEDIA-004](#cap-media-004) | 在群聊发送附件 |  | 群聊输入框 / 添加附件 → 发送 | room\_post |
| [CAP-MEDIA-005](#cap-media-005) | 查看附件读取状态和下载文件 |  | 消息正文 / 附件卡 → 悬停状态或点击下载<br>群聊消息 / 已发送附件卡 | conv\_delivery · message\_get<br>media\_file · message\_file\_get<br>media\_file · file\_read |
| [CAP-MEDIA-006](#cap-media-006) | 查看大图、保存 WebP 和下载原图 |  | 对话正文 / 图片缩略图<br>大图查看器 / 保存图片、下载原图 | media\_file · message\_file\_get<br>media\_file · file\_read |
| [CAP-MEDIA-007](#cap-media-007) | 阅读 Markdown、表格和折叠代码块 |  | 对话正文 / 富文本、表格、代码块 |  |
| [CAP-MEDIA-008](#cap-media-008) | 播放消息中的音频和视频 |  | 消息正文 / 音频或视频播放器 | media\_file · message\_playback\_get |
| [CAP-MEDIA-009](#cap-media-009) | 打开消息正文引用的项目文件 |  | 对话正文 / 点击 Markdown 本地文件链接 | media\_file · message\_link\_file\_read |
| [CAP-MEDIA-010](#cap-media-010) | 查看指定轮次的回复、图片与文件 |  | 对话历史 / 滚动至该轮助手回复 | conv\_delivery · turn\_outputs |
| [CAP-MEDIA-011](#cap-media-011) | 登记项目文件为成果 |  |  | media\_artifact · artifact\_record |
| [CAP-MEDIA-012](#cap-media-012) | 提交成果新版本 |  |  | media\_artifact · artifact\_record |
| [CAP-MEDIA-013](#cap-media-013) | 查找成果、来源和版本记录 |  | 外部助手项目活动 / 选择项目 → 待审批事项 | media\_artifact · artifact\_list |
| [CAP-MEDIA-015](#cap-media-015) | 打开 HTML 网页成果和 PDF 文件 |  | 对话正文 / 点击已引用的项目 PDF 链接 | media\_artifact · artifact\_open<br>media\_file · file\_read |
| [CAP-MEDIA-016](#cap-media-016) | 从报告生成 HTML 与 PDF 两件成果 |  |  | media\_artifact · web\_output\_create |
| [CAP-MEDIA-017](#cap-media-017) | 用自然语言生成图片 |  | 对话输入框 / 输入生图要求并发送<br>外部助手项目活动 / 选择项目 → 待审批事项 | model\_catalog · list\_image\_models<br>chat\_image · generate\_image<br>project\_image · image\_generate |
| [CAP-MEDIA-018](#cap-media-018) | 按参考图顺序连续改图 |  | 对话输入框 / 附参考图或指明上次成图，发送修改要求<br>外部助手项目活动 / 选择项目 → 待审批事项 | chat\_image · edit\_image<br>project\_image · image\_edit |
| [CAP-MEDIA-019](#cap-media-019) | 增加白边、预览和下载成品 |  | 自制插件 / 增加边框 → 选择图片 → 下载默认尺寸或原尺寸<br>对话输入框 / 给已发送的图片增加边框 | image\_border |
| [CAP-MEDIA-020](#cap-media-020) | 进入仿拍生图工作台并提交照片 |  | 个人工作台 / 退出编辑 → 仿拍生图<br>外部助手项目活动 / 选择项目 → 待审批事项 | photo\_job · photo\_job\_create |
| [CAP-MEDIA-021](#cap-media-021) | 查看仿拍任务状态并取得成品 |  | 个人工作台 / 仿拍生图 → 进入独立工作台 | photo\_job · photo\_job\_get<br>media\_file · file\_read |
| [CAP-MEDIA-022](#cap-media-022) | 自动登记并下载持续事项的核验成果 |  | 持续事项 / 委派草稿 → 把核验通过的草稿保存为项目成果<br>持续事项 / 最新成果或历史结果 → 下载项目成果 | dot\_ongoing\_create<br>dot\_ongoing\_list<br>media\_file · file\_read |

## CAP-MEDIA-001

### 选择、粘贴和上传附件

业务操作

选择后先显示草稿。支持摘要计算的 HTTPS 页面先请求上传计划，云端直传失败会提示重试，本机上传等提交信号。

- 需求 [docs/project-management/items/FEAT-003/item.md#chat-attachment-send-01](<../../../docs/project-management/items/FEAT-003/item.md#chat-attachment-send-01>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 单聊和群聊 / 附件按钮 → 选择文件 · onChange · POST /api/uploads/plan，PUT 返回的地址或 POST /api/uploads [ui-feishu/shared/features/attachments/components/AttachmentDraft.tsx#L22](<../../../ui-feishu/shared/features/attachments/components/AttachmentDraft.tsx#L22>)
- 网页 对话输入框 / 粘贴文件 · onPaste [ui-feishu/shared/features/conversations/components/MessageInput.tsx#L19](<../../../ui-feishu/shared/features/conversations/components/MessageInput.tsx#L19>)
- 网页 群聊输入框 / 添加附件 · draft.addFiles [ui-feishu/shared/features/group-chat/components/GroupComposer.tsx#L117](<../../../ui-feishu/shared/features/group-chat/components/GroupComposer.tsx#L117>)
- MCP media\_file · file\_upload · attachment 含 name、mimeType、base64，每件最多 20 MiB [windows/server/external-assistant/file-tools.mjs#L54](<../../../windows/server/external-assistant/file-tools.mjs#L54>)
- 业务 uploadAttachment · 浏览器文件、提交信号和上传计划 [ui-feishu/shared/features/attachments/data/attachmentApi.ts#L5](<../../../ui-feishu/shared/features/attachments/data/attachmentApi.ts#L5>)
- 业务 prepareUpload · 项目附件字节和摘要 [windows/server/external-assistant/file-tools.mjs#L19](<../../../windows/server/external-assistant/file-tools.mjs#L19>)
- 业务 upload · 上传流及文件元数据 [windows/server/media/media-service.mjs#L221](<../../../windows/server/media/media-service.mjs#L221>)
- 业务 createMediaRoutes · 按来源和对象存储配置决定上传路径 [windows/server/media/routes.mjs#L3](<../../../windows/server/media/routes.mjs#L3>)
- 相关能力 [CAP-MEDIA-002](MEDIA.md#cap-media-002)、[CAP-MEDIA-003](MEDIA.md#cap-media-003)、[CAP-MEDIA-004](MEDIA.md#cap-media-004)
- 差异 file\_upload 直接调用 media.upload，未经过网页的对象存储计划分流。

## CAP-MEDIA-002

### 移除草稿附件、取消上传和选择附带原图

设备本地行为

移除单件或取消传输。图片可选择保留本地原件，恢复的已上传附件沿用已有文件。

- 需求 [docs/project-management/items/FEAT-003/item.md#image-send-webp](<../../../docs/project-management/items/FEAT-003/item.md#image-send-webp>)、[docs/project-management/items/FEAT-003/item.md#chat-attachment-send-01](<../../../docs/project-management/items/FEAT-003/item.md#chat-attachment-send-01>)
- 网页 附件预览区 / 移除附件、取消上传、勾选“原图” · onRemove、onCancelUpload、onChange [ui-feishu/shared/features/attachments/components/AttachmentDraft.tsx#L58-L77](<../../../ui-feishu/shared/features/attachments/components/AttachmentDraft.tsx#L58-L77>)
- 业务 canIncludeOriginal · 有预览且仍持有本地 File 的草稿 [ui-feishu/shared/features/attachments/hooks/useAttachmentDraft.ts#L16](<../../../ui-feishu/shared/features/attachments/hooks/useAttachmentDraft.ts#L16>)
- 业务 prepareImage · 待编码的图片和取消信号 [ui-feishu/shared/features/attachments/data/imageUpload.ts#L40](<../../../ui-feishu/shared/features/attachments/data/imageUpload.ts#L40>)
- 相关能力 [CAP-MEDIA-001](MEDIA.md#cap-media-001)、[CAP-MEDIA-003](MEDIA.md#cap-media-003)、[CAP-MEDIA-006](MEDIA.md#cap-media-006)

## CAP-MEDIA-003

### 向对话发送附件或加入等候队列

业务操作

先显示预览，上传结束后绑定文件编号。可只发附件，提交受理后按提交编号核对执行状态。

- 需求 [docs/project-management/items/FEAT-003/item.md#chat-attachment-send-01](<../../../docs/project-management/items/FEAT-003/item.md#chat-attachment-send-01>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 对话输入框 / 发送或插入发送 · onSend · POST /api/session/message [ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L207](<../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L207>)
- 网页 对话输入框 / 加入等候队列 · onQueue · POST /api/session/queue [ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L206](<../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L206>)
- MCP conv\_delivery · message\_submit · thread、submissionId、attachment 或 files，合计最多 6 件 [windows/server/external-assistant/conversation-tools.mjs#L195](<../../../windows/server/external-assistant/conversation-tools.mjs#L195>)
- MCP conv\_delivery · employee\_message · employee、attachment 或 files [windows/server/external-assistant/conversation-tools.mjs#L200](<../../../windows/server/external-assistant/conversation-tools.mjs#L200>)
- MCP conv\_delivery · queue\_add · thread、attachment 或 files，可设 held [windows/server/external-assistant/conversation-tools.mjs#L197](<../../../windows/server/external-assistant/conversation-tools.mjs#L197>)
- 业务 prepareMessageAttachments · 草稿预览和 finishUpload 回调 [ui-feishu/shared/features/attachments/hooks/useAttachmentDraft.ts#L170](<../../../ui-feishu/shared/features/attachments/hooks/useAttachmentDraft.ts#L170>)
- 业务 externalMessages · 项目文件与消息提交记录 [windows/server/external-assistant/messages.mjs#L22](<../../../windows/server/external-assistant/messages.mjs#L22>)
- 业务 resolveIncoming · 本地或云端附件编号 [windows/server/media/cos-attachments.mjs#L79](<../../../windows/server/media/cos-attachments.mjs#L79>)
- 业务 deliverInput · 本轮正文与解析后的附件 [windows/server/conversations/conversation-input.mjs#L22](<../../../windows/server/conversations/conversation-input.mjs#L22>)
- 业务 createFollowUpQueueRoutes · 解析排队附件并按请求编号入队 [windows/server/follow-up-queue/routes.mjs#L15](<../../../windows/server/follow-up-queue/routes.mjs#L15>)
- 业务 createConversationMessageRoutes · 解析附件并提交到当前会话 [windows/server/conversations/routes/conversation-message-routes.mjs#L9](<../../../windows/server/conversations/routes/conversation-message-routes.mjs#L9>)
- 相关能力 [CAP-MEDIA-001](MEDIA.md#cap-media-001)、[CAP-MEDIA-002](MEDIA.md#cap-media-002)、[CAP-CONV-004](CONV.md#cap-conv-004)、[CAP-CONV-006](CONV.md#cap-conv-006)

## CAP-MEDIA-004

### 在群聊发送附件

业务操作

群内先显示发送中的消息，上传完成后按消息编号提交附件和引用。

- 需求 [docs/project-management/items/FEAT-003/item.md#chat-attachment-send-01](<../../../docs/project-management/items/FEAT-003/item.md#chat-attachment-send-01>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 群聊输入框 / 添加附件 → 发送 · onSend · POST /api/group/message [ui-feishu/shared/features/group-chat/components/GroupComposer.tsx#L53](<../../../ui-feishu/shared/features/group-chat/components/GroupComposer.tsx#L53>)
- MCP room\_post · room、files，可附 text、replyTo、mentions [windows/server/external-assistant/room-tools.mjs#L74](<../../../windows/server/external-assistant/room-tools.mjs#L74>)
- 业务 createGroupRoutes · 解析群消息的 attachmentIds [windows/server/group-chat/routes.mjs#L12](<../../../windows/server/group-chat/routes.mjs#L12>)
- 业务 postGroupMessage · 群、发言身份、消息编号和附件 [windows/server/group-chat/sharing.mjs#L11](<../../../windows/server/group-chat/sharing.mjs#L11>)
- 相关能力 [CAP-MEDIA-001](MEDIA.md#cap-media-001)、[CAP-MEDIA-005](MEDIA.md#cap-media-005)

## CAP-MEDIA-005

### 查看附件读取状态和下载文件

业务操作

卡片显示文件名和读取状态，有解析错误时悬停查看。下载保留文件名，助手按消息导出后分段读取。

- 需求 [docs/project-management/items/FEAT-003/item.md#chat-attachment-card-01](<../../../docs/project-management/items/FEAT-003/item.md#chat-attachment-card-01>)
- 网页 消息正文 / 附件卡 → 悬停状态或点击下载 · title、href · GET /api/media/:id?download=1 [ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L126-L140](<../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L126-L140>)
- 网页 群聊消息 / 已发送附件卡 · groupSessionMessage · GET /api/group/messages [ui-feishu/shared/features/group-chat/components/MessageTimeline.tsx#L39-L46](<../../../ui-feishu/shared/features/group-chat/components/MessageTimeline.tsx#L39-L46>)
- MCP conv\_delivery · message\_get · thread、message [windows/server/external-assistant/history-tools.mjs#L148](<../../../windows/server/external-assistant/history-tools.mjs#L148>)
- MCP media\_file · message\_file\_get · thread 或 room，message，按 file 或 index 选择，format=original [windows/server/external-assistant/file-tools.mjs#L95](<../../../windows/server/external-assistant/file-tools.mjs#L95>)
- MCP media\_file · file\_read · file，offset 和 size 按字节，单段最多 65536 字节 [windows/server/external-assistant/file-tools.mjs#L58](<../../../windows/server/external-assistant/file-tools.mjs#L58>)
- 业务 Block · 文件内容块、readStatus 和 readError [ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L115](<../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L115>)
- 业务 serve · 媒体编号、预览规格与下载标记 [windows/server/media/media-service.mjs#L235](<../../../windows/server/media/media-service.mjs#L235>)
- 业务 locate · 项目可读文件和版本摘要 [windows/server/external-assistant/file-tools.mjs#L34](<../../../windows/server/external-assistant/file-tools.mjs#L34>)
- 相关能力 [CAP-MEDIA-006](MEDIA.md#cap-media-006)、[CAP-MEDIA-009](MEDIA.md#cap-media-009)、[CAP-MEDIA-010](MEDIA.md#cap-media-010)

## CAP-MEDIA-006

### 查看大图、保存 WebP 和下载原图

业务操作

点击缩略图打开大图。只有 WebP 时隐藏原图下载，助手请求原件也会收到提示。

- 需求 [docs/project-management/items/FEAT-003/item.md#image-controls](<../../../docs/project-management/items/FEAT-003/item.md#image-controls>)、[docs/project-management/items/FEAT-003/item.md#image-send-webp](<../../../docs/project-management/items/FEAT-003/item.md#image-send-webp>)
- 网页 对话正文 / 图片缩略图 · openViewer · GET /api/media/:id?preview=display [ui-feishu/shared/features/conversations/rendering/RenderedImage.tsx#L111](<../../../ui-feishu/shared/features/conversations/rendering/RenderedImage.tsx#L111>)
- 网页 大图查看器 / 保存图片、下载原图 · href · GET /api/media/:id?preview=display&save=1 或 ?download=1 [ui-feishu/shared/features/conversations/rendering/RenderedImage.tsx#L155-L156](<../../../ui-feishu/shared/features/conversations/rendering/RenderedImage.tsx#L155-L156>)
- MCP media\_file · message\_file\_get · message、thread 或 room，图片默认 webp，可选 original [windows/server/external-assistant/file-tools.mjs#L95](<../../../windows/server/external-assistant/file-tools.mjs#L95>)
- MCP media\_file · file\_read · file，offset 和 size 按字节，单段最多 65536 字节 [windows/server/external-assistant/file-tools.mjs#L58](<../../../windows/server/external-assistant/file-tools.mjs#L58>)
- 业务 RenderedImage · 缩略图、展示图和 webpOnly 标记 [ui-feishu/shared/features/conversations/rendering/RenderedImage.tsx#L40](<../../../ui-feishu/shared/features/conversations/rendering/RenderedImage.tsx#L40>)
- 业务 serve · 媒体编号、预览规格与下载标记 [windows/server/media/media-service.mjs#L235](<../../../windows/server/media/media-service.mjs#L235>)
- 业务 displayImage · 消息图片的展示版字节 [windows/server/media/media-service.mjs#L311](<../../../windows/server/media/media-service.mjs#L311>)
- 业务 createPreview · 两端共用的缩略图和展示图缓存 [windows/server/media/media-service.mjs#L100](<../../../windows/server/media/media-service.mjs#L100>)
- 相关能力 [CAP-MEDIA-002](MEDIA.md#cap-media-002)、[CAP-MEDIA-005](MEDIA.md#cap-media-005)、[CAP-MEDIA-017](MEDIA.md#cap-media-017)、[CAP-MEDIA-018](MEDIA.md#cap-media-018)、[CAP-MEDIA-019](MEDIA.md#cap-media-019)

## CAP-MEDIA-007

### 阅读 Markdown、表格和折叠代码块

纯展示

按 GFM 渲染表格和链接，代码块按当前展示模式折叠或展开。Mermaid 代码块交给图表组件。

- 需求 [docs/project-management/items/FEAT-003/item.md#content-preview](<../../../docs/project-management/items/FEAT-003/item.md#content-preview>)
- 网页 对话正文 / 富文本、表格、代码块 · MarkdownContent、MarkdownCode [ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L23-L49](<../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L23-L49>)
- 业务 MarkdownContent · Markdown 文本和消息上下文 [ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L33](<../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L33>)
- 业务 MarkdownCode · 代码节点与折叠选项 [ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L23](<../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L23>)
- 相关能力 [CAP-MEDIA-008](MEDIA.md#cap-media-008)、[CAP-MEDIA-009](MEDIA.md#cap-media-009)、[CAP-MEDIA-010](MEDIA.md#cap-media-010)

## CAP-MEDIA-008

### 播放消息中的音频和视频

纯展示

先加载元数据，使用浏览器播放、暂停和定位控件。

- 需求 [docs/project-management/items/FEAT-003/item.md](<../../../docs/project-management/items/FEAT-003/item.md>)
- 网页 消息正文 / 音频或视频播放器 · controls · 本地媒体 GET /api/media/:id [ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L122-L123](<../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L122-L123>)
- MCP media\_file · message\_playback\_get · project、thread、message [windows/server/external-assistant/history-tools.mjs](<../../../windows/server/external-assistant/history-tools.mjs>)
- 业务 Block · audio 或 video 内容块的 source [ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L115](<../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L115>)
- 业务 serve · 媒体编号、预览规格与下载标记 [windows/server/media/media-service.mjs#L235](<../../../windows/server/media/media-service.mjs#L235>)
- 相关能力 [CAP-MEDIA-005](MEDIA.md#cap-media-005)、[CAP-MEDIA-007](MEDIA.md#cap-media-007)、[CAP-MEDIA-010](MEDIA.md#cap-media-010)

## CAP-MEDIA-009

### 打开消息正文引用的项目文件

业务操作

核对原消息确实引用该文件且实际路径位于会话项目内。文本和 HTML 源码按文本打开，PDF 可内嵌显示。

- 需求 [docs/project-management/items/FEAT-003/item.md#content-preview](<../../../docs/project-management/items/FEAT-003/item.md#content-preview>)
- 网页 对话正文 / 点击 Markdown 本地文件链接 · urlTransform、href · GET /api/session/file?threadId=…&messageId=…&href=… [ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L39-L46](<../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L39-L46>)
- MCP media\_file · message\_link\_file\_read · project、thread、message、href、offset、size [windows/server/external-assistant/history-tools.mjs](<../../../windows/server/external-assistant/history-tools.mjs>)
- 业务 resolveConversationFile · 原消息链接、项目根目录与实际文件路径 [windows/server/conversations/conversation-file.mjs#L9](<../../../windows/server/conversations/conversation-file.mjs#L9>)
- 业务 serve · 媒体编号、预览规格与下载标记 [windows/server/media/media-service.mjs#L235](<../../../windows/server/media/media-service.mjs#L235>)
- 相关能力 [CAP-MEDIA-005](MEDIA.md#cap-media-005)、[CAP-MEDIA-007](MEDIA.md#cap-media-007)、[CAP-MEDIA-015](MEDIA.md#cap-media-015)

## CAP-MEDIA-010

### 查看指定轮次的回复、图片与文件

业务操作

网页按消息展示正文和媒体。助手按协议轮次号或轮次号筛选助手消息，返回可读内容块。

- 需求 [docs/project-management/items/FEAT-003/item.md](<../../../docs/project-management/items/FEAT-003/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 对话历史 / 滚动至该轮助手回复 · ContentRenderer · GET /api/session [ui-feishu/shared/features/conversations/components/ConversationView.tsx#L118](<../../../ui-feishu/shared/features/conversations/components/ConversationView.tsx#L118>)
- MCP conv\_delivery · turn\_outputs · thread、turn [windows/server/external-assistant/history-tools.mjs#L150](<../../../windows/server/external-assistant/history-tools.mjs#L150>)
- 业务 readHistory · 授权会话的消息历史 [windows/server/external-assistant/history-tools.mjs#L16](<../../../windows/server/external-assistant/history-tools.mjs#L16>)
- 业务 ContentRenderer · 消息正文及有序内容块 [ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L147](<../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L147>)
- 业务 detail · 公开内容块和可读附件 [windows/server/external-assistant/history-tools.mjs#L125](<../../../windows/server/external-assistant/history-tools.mjs#L125>)
- 业务 createConversationHistoryRoutes · 两端读取的会话历史 [windows/server/conversations/routes/conversation-history-routes.mjs#L13](<../../../windows/server/conversations/routes/conversation-history-routes.mjs#L13>)
- 相关能力 [CAP-CONV-002](CONV.md#cap-conv-002)、[CAP-MEDIA-005](MEDIA.md#cap-media-005)、[CAP-MEDIA-006](MEDIA.md#cap-media-006)、[CAP-MEDIA-007](MEDIA.md#cap-media-007)、[CAP-MEDIA-008](MEDIA.md#cap-media-008)

## CAP-MEDIA-011

### 登记项目文件为成果

业务操作

按任务登记来源文件，计算文件摘要并创建首版。服务端另有 POST /api/artifacts/publish，可按群消息和创建者登记。

- 需求 [docs/project-management/items/FEAT-007/item.md](<../../../docs/project-management/items/FEAT-007/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP media\_artifact · artifact\_record · 原动作=首次登记；task、file，可用 message 关联本助手在项目群的消息 [windows/server/external-assistant/output-tools.mjs#L48](<../../../windows/server/external-assistant/output-tools.mjs#L48>)
- 业务 createArtifactRoutes · 成果编号和请求参数 [windows/server/artifacts/routes.mjs](<../../../windows/server/artifacts/routes.mjs>)
- 业务 publish · 任务、来源文件、作者、关联消息、既有成果和预期版本 [windows/server/artifacts/artifact-service.mjs#L127](<../../../windows/server/artifacts/artifact-service.mjs#L127>)
- 相关能力 [CAP-MEDIA-001](MEDIA.md#cap-media-001)、[CAP-MEDIA-012](MEDIA.md#cap-media-012)、[CAP-MEDIA-013](MEDIA.md#cap-media-013)、[CAP-SYS-015](SYS.md#cap-sys-015)、[CAP-SYS-017](SYS.md#cap-sys-017)、[CAP-MEDIA-022](MEDIA.md#cap-media-022)
- 差异 当前网页没有直接选择任意项目文件登记成果的控件。持续事项只自动保存核验通过的草稿。

## CAP-MEDIA-012

### 提交成果新版本

业务操作

指定旧成果并核对同一任务和作者。成功后旧版标记为 superseded，版本冲突提示先读取新版。

- 需求 [docs/project-management/items/FEAT-007/item.md](<../../../docs/project-management/items/FEAT-007/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP media\_artifact · artifact\_record · 原动作=新版本；task、file、previous，可指定 expectedVersion [windows/server/external-assistant/output-tools.mjs#L48](<../../../windows/server/external-assistant/output-tools.mjs#L48>)
- 业务 createArtifactRoutes · 成果编号和请求参数 [windows/server/artifacts/routes.mjs](<../../../windows/server/artifacts/routes.mjs>)
- 业务 records · 按项目任务或群消息归属筛选成果及版本 [windows/server/external-assistant/project-data.mjs#L84](<../../../windows/server/external-assistant/project-data.mjs#L84>)
- 业务 publish · 任务、来源文件、作者、关联消息、既有成果和预期版本 [windows/server/artifacts/artifact-service.mjs#L127](<../../../windows/server/artifacts/artifact-service.mjs#L127>)
- 相关能力 [CAP-MEDIA-011](MEDIA.md#cap-media-011)、[CAP-MEDIA-013](MEDIA.md#cap-media-013)、[CAP-SYS-015](SYS.md#cap-sys-015)、[CAP-SYS-017](SYS.md#cap-sys-017)
- 差异 POST /api/artifacts/publish 支持 artifactId 和 expectedVersion，当前网页未提供选择旧成果提交新版的控件。

## CAP-MEDIA-013

### 查找成果、来源和版本记录

业务操作 · 在成果审批中，MCP 只可查询，批准或驳回由本人在网页确认。artifact\_review 是活动事件名。

待审批项可见当前版本。项目查询返回任务、关联消息、当前版本号及可见版本的文件和审核状态。

- 需求 [docs/project-management/items/FEAT-007/item.md](<../../../docs/project-management/items/FEAT-007/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 外部助手项目活动 / 选择项目 → 待审批事项 · setWaiting · GET /api/external-assistant?waiting=… [ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx#L36](<../../../ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx#L36>)
- MCP media\_artifact · artifact\_list · 无业务筛选参数，按授权项目列出 [windows/server/external-assistant/tools.mjs#L181](<../../../windows/server/external-assistant/tools.mjs#L181>)
- 业务 records · 按项目任务或群消息归属筛选成果及版本 [windows/server/external-assistant/project-data.mjs#L84](<../../../windows/server/external-assistant/project-data.mjs#L84>)
- 业务 reviews · 各成果当前版本的审核决定 [windows/server/external-assistant/project-data.mjs#L91](<../../../windows/server/external-assistant/project-data.mjs#L91>)
- 业务 list · 成果集合，可按消息或任务筛选 [windows/server/artifacts/artifact-service.mjs#L215](<../../../windows/server/artifacts/artifact-service.mjs#L215>)
- 业务 get · 成果编号 [windows/server/artifacts/artifact-service.mjs#L209](<../../../windows/server/artifacts/artifact-service.mjs#L209>)
- 相关能力 [CAP-MEDIA-011](MEDIA.md#cap-media-011)、[CAP-MEDIA-012](MEDIA.md#cap-media-012)、[CAP-SYS-015](SYS.md#cap-sys-015)、[CAP-SYS-017](SYS.md#cap-sys-017)、[CAP-MEDIA-015](MEDIA.md#cap-media-015)
- 差异 网页待审批列表仅列当前待审项。GET /api/artifacts 和 GET /api/artifacts/:id 已有路由，当前网页缺少完整版本浏览入口。

## CAP-MEDIA-015

### 打开 HTML 网页成果和 PDF 文件

业务操作

PDF 可由浏览器内嵌打开。GET /api/artifacts/:id/open-html 校验当前 HTML 后重定向至 /artifact-preview/:ticket。助手选择对应格式的成果编号和版本，再读取文件。

- 需求 [docs/project-management/items/FEAT-008/item.md](<../../../docs/project-management/items/FEAT-008/item.md>)、[docs/project-management/items/FEAT-007/item.md](<../../../docs/project-management/items/FEAT-007/item.md>)
- 网页 对话正文 / 点击已引用的项目 PDF 链接 · urlTransform · GET /api/session/file [ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L43-L46](<../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L43-L46>)
- MCP media\_artifact · artifact\_open · artifact、version 默认当前版，format 为 html、pdf 或 original [windows/server/external-assistant/output-tools.mjs#L70](<../../../windows/server/external-assistant/output-tools.mjs#L70>)
- MCP media\_file · file\_read · file，offset 和 size 按字节，单段最多 65536 字节 [windows/server/external-assistant/file-tools.mjs#L58](<../../../windows/server/external-assistant/file-tools.mjs#L58>)
- 业务 createArtifactRoutes · 成果编号和请求参数 [windows/server/artifacts/routes.mjs](<../../../windows/server/artifacts/routes.mjs>)
- 业务 previewForArtifact · 当前 HTML 成果和限时预览地址 [windows/server/artifacts/web-output-service.mjs#L182](<../../../windows/server/artifacts/web-output-service.mjs#L182>)
- 业务 readPreview · 预览票据与 HTML 内容 [windows/server/artifacts/web-output-service.mjs#L195](<../../../windows/server/artifacts/web-output-service.mjs#L195>)
- 业务 serve · 媒体编号、预览规格与下载标记 [windows/server/media/media-service.mjs#L235](<../../../windows/server/media/media-service.mjs#L235>)
- 业务 records · 按项目任务或群消息归属筛选成果及版本 [windows/server/external-assistant/project-data.mjs#L84](<../../../windows/server/external-assistant/project-data.mjs#L84>)
- 相关能力 [CAP-MEDIA-009](MEDIA.md#cap-media-009)、[CAP-MEDIA-013](MEDIA.md#cap-media-013)、[CAP-MEDIA-016](MEDIA.md#cap-media-016)
- 差异 当前网页缺少成对的 HTML 和 PDF 成果预览控件。正文链接打开 HTML 源码，artifact\_open 返回文件引用，均未使用网页成果预览票据。

## CAP-MEDIA-016

### 从报告生成 HTML 与 PDF 两件成果

业务操作

排版正文和文本附件，校验并发布 HTML，再从预览页渲染和发布 PDF。PDF 失败时保留 HTML，返回 pdf=failed。

- 需求 [docs/project-management/items/FEAT-008/item.md](<../../../docs/project-management/items/FEAT-008/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- MCP media\_artifact · web\_output\_create · task、brief、可选 sourceRefs 最多 4 件 [windows/server/external-assistant/output-tools.mjs#L80](<../../../windows/server/external-assistant/output-tools.mjs#L80>)
- 业务 reportHtml · 报告正文及项目文本文件 [windows/server/external-assistant/output-tools.mjs#L25](<../../../windows/server/external-assistant/output-tools.mjs#L25>)
- 业务 completeJob · 网页作业、任务归属和 PDF 渲染结果 [windows/server/artifacts/web-output-service.mjs#L217](<../../../windows/server/artifacts/web-output-service.mjs#L217>)
- 业务 publish · 任务、来源文件、作者、关联消息、既有成果和预期版本 [windows/server/artifacts/artifact-service.mjs#L127](<../../../windows/server/artifacts/artifact-service.mjs#L127>)
- 相关能力 [CAP-MEDIA-011](MEDIA.md#cap-media-011)、[CAP-MEDIA-015](MEDIA.md#cap-media-015)
- 差异 当前网页没有直接提交报告生成双文件的控件。工具返回任务成果，未调用群消息发送流程。

## CAP-MEDIA-017

### 用自然语言生成图片

业务操作 · 原生会话工具校验 nativeTools。项目工具先申请本人批准，再执行并登记成果。

对话中按提示词生成，结果直接显示一次。项目任务经本人批准后返回文件和成果。

- 需求 [docs/project-management/items/FEAT-015/item.md](<../../../docs/project-management/items/FEAT-015/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 对话输入框 / 输入生图要求并发送 · onSend · POST /api/session/message [ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L207](<../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L207>)
- 网页 外部助手项目活动 / 选择项目 → 待审批事项 · setWaiting · GET /api/external-assistant?waiting=… [ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx#L36](<../../../ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx#L36>)
- MCP model\_catalog · list\_image\_models · pricing 可选，读取模型和默认候选 [windows/server/external-assistant/output-tools.mjs#L97](<../../../windows/server/external-assistant/output-tools.mjs#L97>)
- MCP chat\_image · generate\_image · prompt，可选 size、resolution、n（1 至 20） [windows/server/image-generation/conversation-image-tools.mjs#L52](<../../../windows/server/image-generation/conversation-image-tools.mjs#L52>)
- MCP project\_image · image\_generate · task、prompt，可选 size、resolution、count（1 至 4） [windows/server/external-assistant/output-tools.mjs#L121](<../../../windows/server/external-assistant/output-tools.mjs#L121>)
- 业务 registerConversationImageTools · 原生会话工具上下文及图片参数 [windows/server/image-generation/conversation-image-tools.mjs#L44](<../../../windows/server/image-generation/conversation-image-tools.mjs#L44>)
- 业务 createConfiguredImageClient · 配置的图片供应商、模型和输出目录 [windows/server/image-generation/configured-image-client.mjs#L11](<../../../windows/server/image-generation/configured-image-client.mjs#L11>)
- 业务 toolImageBlocks · 工具结果内的图片和媒体引用 [windows/server/media/content-media.mjs#L56](<../../../windows/server/media/content-media.mjs#L56>)
- 业务 executeApproved · 本人已批准的操作、项目授权和版本 [windows/server/external-assistant/approval-tools.mjs#L50](<../../../windows/server/external-assistant/approval-tools.mjs#L50>)
- 业务 executeOutput · 复核素材与配置后执行项目请求 [windows/server/external-assistant/output-tools.mjs#L181](<../../../windows/server/external-assistant/output-tools.mjs#L181>)
- 业务 publish · 任务、来源文件、作者、关联消息、既有成果和预期版本 [windows/server/artifacts/artifact-service.mjs#L127](<../../../windows/server/artifacts/artifact-service.mjs#L127>)
- 相关能力 [CAP-MEDIA-006](MEDIA.md#cap-media-006)、[CAP-MEDIA-011](MEDIA.md#cap-media-011)、[CAP-MEDIA-018](MEDIA.md#cap-media-018)
- 差异 对话工具与项目工具分别处理输出，数量上限和交付位置不同。

## CAP-MEDIA-018

### 按参考图顺序连续改图

业务操作 · 原生会话工具校验 nativeTools。项目工具先申请本人批准，再执行并登记成果。

助手按指定顺序传入参考图，可选择构图参考序号。对话结果作为新图片展示，项目任务使用已登记的项目文件。

- 需求 [docs/project-management/items/FEAT-015/item.md](<../../../docs/project-management/items/FEAT-015/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 对话输入框 / 附参考图或指明上次成图，发送修改要求 · onSend · POST /api/session/message [ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L207](<../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L207>)
- 网页 外部助手项目活动 / 选择项目 → 待审批事项 · setWaiting · GET /api/external-assistant?waiting=… [ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx#L36](<../../../ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx#L36>)
- MCP chat\_image · edit\_image · prompt、image\_paths 1 至 16 项，可选 mask\_path、aspect\_source\_image\_index [windows/server/image-generation/conversation-image-tools.mjs#L54](<../../../windows/server/image-generation/conversation-image-tools.mjs#L54>)
- MCP project\_image · image\_edit · task、prompt、inputs 1 至 6 项，可选 aspect\_source\_image\_index [windows/server/external-assistant/output-tools.mjs#L123](<../../../windows/server/external-assistant/output-tools.mjs#L123>)
- 业务 registerConversationImageTools · 原生会话工具上下文及图片参数 [windows/server/image-generation/conversation-image-tools.mjs#L44](<../../../windows/server/image-generation/conversation-image-tools.mjs#L44>)
- 业务 createConfiguredImageClient · 配置的图片供应商、模型和输出目录 [windows/server/image-generation/configured-image-client.mjs#L11](<../../../windows/server/image-generation/configured-image-client.mjs#L11>)
- 业务 toolImageBlocks · 工具结果内的图片和媒体引用 [windows/server/media/content-media.mjs#L56](<../../../windows/server/media/content-media.mjs#L56>)
- 业务 executeApproved · 本人已批准的操作、项目授权和版本 [windows/server/external-assistant/approval-tools.mjs#L50](<../../../windows/server/external-assistant/approval-tools.mjs#L50>)
- 业务 executeOutput · 复核素材与配置后执行项目请求 [windows/server/external-assistant/output-tools.mjs#L181](<../../../windows/server/external-assistant/output-tools.mjs#L181>)
- 相关能力 [CAP-MEDIA-003](MEDIA.md#cap-media-003)、[CAP-MEDIA-006](MEDIA.md#cap-media-006)、[CAP-MEDIA-017](MEDIA.md#cap-media-017)
- 差异 对话使用图片路径并支持蒙版，项目工具只接收项目文件编号，参考图上限也不同。

## CAP-MEDIA-019

### 增加白边、预览和下载成品

业务操作

网页本机预览后下载，原对话可直接引用已发送附件，自动显示成品。项目调用返回可读取的文件。

- 需求 [docs/project-management/items/FEAT-015/item.md](<../../../docs/project-management/items/FEAT-015/item.md>)
- 网页 自制插件 / 增加边框 → 选择图片 → 下载默认尺寸或原尺寸 · download [negus-plugins/image-border/frontend/index.tsx#L248-L252](<../../../negus-plugins/image-border/frontend/index.tsx#L248-L252>)
- 网页 对话输入框 / 给已发送的图片增加边框 · onSend · POST /api/session/message [ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L207](<../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L207>)
- MCP image\_border · file、size、optimize、high、midHigh、format、quality 为顶层参数 [negus-plugins/image-border/mcp/index.mjs#L5](<../../../negus-plugins/image-border/mcp/index.mjs#L5>)
- 业务 renderBorderedImage · 图片、输出尺寸、细节和编码选项 [negus-plugins/image-border/shared/border.mjs#L142](<../../../negus-plugins/image-border/shared/border.mjs#L142>)
- 业务 borderOutput · 输入图片字节和 Canvas 渲染参数 [negus-plugins/image-border/backend/index.mjs#L4](<../../../negus-plugins/image-border/backend/index.mjs#L4>)
- 业务 toolImageBlocks · 工具结果内的图片和媒体引用 [windows/server/media/content-media.mjs#L56](<../../../windows/server/media/content-media.mjs#L56>)
- 相关能力 [CAP-MEDIA-006](MEDIA.md#cap-media-006)、[CAP-MEDIA-018](MEDIA.md#cap-media-018)

## CAP-MEDIA-020

### 进入仿拍生图工作台并提交照片

业务操作 · 项目工具在向工作台提交素材前请求本人批准。

进入独立工作台。项目请求获批后依次上传照片，再用素材编号、提示词、比例和分辨率创建任务，返回任务号。

- 需求 [docs/project-management/items/FEAT-015/item.md#L116](<../../../docs/project-management/items/FEAT-015/item.md#L116>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 个人工作台 / 退出编辑 → 仿拍生图 · href · GET /api/apps/lynn/ [ui-feishu/shared/features/desktop/EditableDesktop.tsx#L125](<../../../ui-feishu/shared/features/desktop/EditableDesktop.tsx#L125>)
- 网页 外部助手项目活动 / 选择项目 → 待审批事项 · setWaiting · GET /api/external-assistant?waiting=… [ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx#L36](<../../../ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx#L36>)
- MCP photo\_job · photo\_job\_create · task、files 2 至 4 件，options 含 prompt、ratio、resolution [windows/server/external-assistant/output-tools.mjs#L125](<../../../windows/server/external-assistant/output-tools.mjs#L125>)
- 业务 executeApproved · 本人已批准的操作、项目授权和版本 [windows/server/external-assistant/approval-tools.mjs#L50](<../../../windows/server/external-assistant/approval-tools.mjs#L50>)
- 业务 executeOutput · 复核素材与配置后执行项目请求 [windows/server/external-assistant/output-tools.mjs#L181](<../../../windows/server/external-assistant/output-tools.mjs#L181>)
- 业务 lynn · 工作台相对路径、请求体和可选配置快照 [windows/server/external-assistant/output-tools.mjs#L176](<../../../windows/server/external-assistant/output-tools.mjs#L176>)
- 业务 createLynnWorkbenchRoutes · 挂载独立工作台的 mobile-route，读取图片连接及模型目录 [windows/server/image-generation/lynn-workbench-routes.mjs#L9](<../../../windows/server/image-generation/lynn-workbench-routes.mjs#L9>)
- 相关能力 [CAP-MEDIA-001](MEDIA.md#cap-media-001)、[CAP-MEDIA-021](MEDIA.md#cap-media-021)
- 差异 本仓库只挂载工作台。POST /api/apps/lynn/api/uploads 和 /api/apps/lynn/api/jobs 的表单控件与处理实现位于独立仓库。

## CAP-MEDIA-021

### 查看仿拍任务状态并取得成品

业务操作

按任务号分别读取生成状态和保存状态。仅 state=ready 且 saveState=saved 时读取 PNG，存为项目文件供分段下载。

- 需求 [docs/project-management/items/FEAT-015/item.md#L116](<../../../docs/project-management/items/FEAT-015/item.md#L116>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 个人工作台 / 仿拍生图 → 进入独立工作台 · href · GET /api/apps/lynn/ [ui-feishu/shared/features/desktop/EditableDesktop.tsx#L125](<../../../ui-feishu/shared/features/desktop/EditableDesktop.tsx#L125>)
- MCP photo\_job · photo\_job\_get · job 为 UUID，须匹配本项目已执行的照片审批记录 [windows/server/external-assistant/output-tools.mjs#L129](<../../../windows/server/external-assistant/output-tools.mjs#L129>)
- MCP media\_file · file\_read · file，offset 和 size 按字节，单段最多 65536 字节 [windows/server/external-assistant/file-tools.mjs#L58](<../../../windows/server/external-assistant/file-tools.mjs#L58>)
- 业务 createLynnWorkbenchRoutes · 挂载独立工作台的 mobile-route，读取图片连接及模型目录 [windows/server/image-generation/lynn-workbench-routes.mjs#L9](<../../../windows/server/image-generation/lynn-workbench-routes.mjs#L9>)
- 业务 lynn · GET /api/apps/lynn/api/jobs/:job 与 GET /api/apps/lynn/api/assets/:job.png [windows/server/external-assistant/output-tools.mjs#L176](<../../../windows/server/external-assistant/output-tools.mjs#L176>)
- 业务 saveImage · 工作台 PNG 字节及任务编号 [windows/server/external-assistant/output-tools.mjs#L152](<../../../windows/server/external-assistant/output-tools.mjs#L152>)
- 相关能力 [CAP-MEDIA-005](MEDIA.md#cap-media-005)、[CAP-MEDIA-020](MEDIA.md#cap-media-020)
- 差异 GET /api/apps/lynn/api/jobs/:job 与 assets/:job.png 由独立应用处理。本仓库只可定位网页启动入口，助手查询还要求项目审批记录。

## CAP-MEDIA-022

### 自动登记并下载持续事项的核验成果

业务操作

授权保存后，草稿通过核验才登记。按事项和子任务复用发布编号，最新成果与历史结果均可下载。

- 需求 [docs/project-management/items/FEAT-028/item.md#L49](<../../../docs/project-management/items/FEAT-028/item.md#L49>)、[docs/project-management/items/FEAT-007/item.md](<../../../docs/project-management/items/FEAT-007/item.md>)、[docs/project-management/items/FEAT-025/item.md](<../../../docs/project-management/items/FEAT-025/item.md>)
- 网页 持续事项 / 委派草稿 → 把核验通过的草稿保存为项目成果 · submit · POST /api/dot/ongoing [ui-feishu/shared/features/dot/OngoingDot.tsx#L142](<../../../ui-feishu/shared/features/dot/OngoingDot.tsx#L142>)
- 网页 持续事项 / 最新成果或历史结果 → 下载项目成果 · href · GET /api/media/:id [ui-feishu/shared/features/dot/OngoingDot.tsx#L159-L165](<../../../ui-feishu/shared/features/dot/OngoingDot.tsx#L159-L165>)
- MCP dot\_ongoing\_create · delegation 和 saveArtifact 开启，按事项提供目标及来源 [windows/server/dot/tools.mjs#L32](<../../../windows/server/dot/tools.mjs#L32>)
- MCP dot\_ongoing\_list · 可按 project 和 item 查看成果 [windows/server/dot/tools.mjs#L21](<../../../windows/server/dot/tools.mjs#L21>)
- MCP media\_file · file\_read · file，offset 和 size 按字节，单段最多 65536 字节 [windows/server/external-assistant/file-tools.mjs#L58](<../../../windows/server/external-assistant/file-tools.mjs#L58>)
- 业务 createOngoingDot · 核验结果、草稿任务和发布决定 [windows/server/dot/ongoing.mjs#L77](<../../../windows/server/dot/ongoing.mjs#L77>)
- 业务 publish · 任务、来源文件、作者、关联消息、既有成果和预期版本 [windows/server/artifacts/artifact-service.mjs#L127](<../../../windows/server/artifacts/artifact-service.mjs#L127>)
- 业务 serve · 媒体编号、预览规格与下载标记 [windows/server/media/media-service.mjs#L235](<../../../windows/server/media/media-service.mjs#L235>)
- 相关能力 [CAP-MEDIA-011](MEDIA.md#cap-media-011)、[CAP-MEDIA-013](MEDIA.md#cap-media-013)
