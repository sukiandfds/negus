---
id: FEAT-003
type: feature
title: 附件与对话内容渲染
category: development
priority: P6
status: pending_review
updated_at: 2026-12-12 15:36 +08:00
updated_by_type: employee
updated_by_id: 产品分析
source: docs/negus-knowledge/features/feature-records/FEAT-003-attachments-content-rendering.md
related: [FEAT-001, FEAT-002]
---

# 附件与对话内容渲染

## 用户原话

历史功能文档未保存原始用户原话，待补录；不能根据文件内容倒推原话。

### 2026-11-09 原始文件传递

> 我想的是，我发送的文件，尤其是这些小型的文件，1mb都没有的，或者md文件，可以接受到我的服务器端，再对其进行分析。你理解吗？而不是直接提取内容

> .ini 等类型，其实codex和dsh应该是能读取的，就是当成一个文件来解析。而不是尝试提取里面的文本。你能试一下吗？验证一下是不是能够针对本地的ini文件进行解析。

> 不必在意dsh。请你最小改动快速完成开发。

当前有效决定：文件上传后保留原始文件。普通附件以 Codex 标准文件引用“文件名 + 服务器本地路径”交给模型，由模型按需要读取和解析；不再把 Markdown、文本等正文预先拼接进用户消息。图片和音频继续使用原生输入。

### 2026-11-09 助手生成文件交付

> 你觉得要不要也增加，助手生成文件给我的能力？

> 可以。请你快速高效最小改动多服用现有样式完成

当前有效决定：助手在需要交付生成文件时，使用明确的 `::file{path="服务器绝对路径"}` 标记。服务端将该文件登记到现有媒体服务，消息中复用现有附件卡和下载按钮；标记从可见正文移除。普通对话、员工、后台任务和群聊使用同一交付语义。

## 助手初步理解

### 2026-11-16 Mermaid 图表（本轮对话）

用户原话：
> 你有绘制流程图的工具吗？就是代码转图的那种？当前negus窗口能正常渲染展示吗？
> 请你快速帮我完成。然后让一个deepseek来验收。快快快
> 你开发，然后后台让terra来测试吧。

当前有效决定：对话中的 Mermaid 代码块直接显示图形，保留源码查看和复制。普通代码块沿用原行为；不调整对话滚动、定位或测量逻辑。验收模型由最后一句替代为 Terra。范围为前端实现、验证和受控前端发布，不重启后端。验收覆盖有效图形、流式更新、错误源码回退、普通代码及安全渲染。

后续用户原话（同日同一对话）：
> 请你帮我补上基本的符合交互逻辑的功能吧。快速完成还是terra验收。验收通过之后，直接有需要的话进行重启，让我看效果。没需要就不重启。

本次有效补充：点击图或“放大查看”打开预览，提供拖动、滚轮/双指缩放、缩放按钮、适应窗口、原始大小，以及关闭/Esc/遮罩关闭。保留源码与窄屏宽图可读性。不调整受保护的对话滚动逻辑；Terra 验收通过后受控发布，纯前端更新不重启后端。

该部分原始对话上下文未被独立保存，初步理解待补录。

## 简短摘要

支持图片、音频、视频和普通文件在对话中的上传与展示。

## 具体内容

使用场景：用户在单人对话或群聊中发送附件并查看结果。

当前体验：已有图片、音频、视频和普通文件展示，上传链路仍是 Demo 级。

交互变化：补齐上传、预览、下载、失败提示、重试和多端草稿保持。

## 预计效果

用户能明确知道附件是否上传成功、是否可以预览或下载；切换页面或网络异常时不会无提示丢失附件。

## 关联条目

`FEAT-001`、`FEAT-002`

## 当前状态

待体验。

## 当前证据

- `docs/negus-knowledge/features/feature-records/FEAT-003-attachments-content-rendering.md`

### 2026-11-20 公网附件

用户原话（本次对话）：“既然这样，请你完成好修改吧。你亲自改动完成。改动完之后，你安排一个后台任务，用astra low来帮你验证一下。”

确认方案：电脑在线时，公网单聊和群聊选文件即向上海私有 COS 上传原件，可继续输入和移除附件。发送时消息引用附件编号，电脑校验并保存后按现有协议交给助手。本地入口点击发送时保存。每个文件上限继续为 20 MiB。此次不含离线收件或分片。

### 2026-11-20 新对话图片发送反馈

用户在本次对话要求「创建新对话，然后附加图片，然后分别在上传时和上传完成后点击发送，看看乐观消息有没有立刻显示在对话框」，并要求「你修复，让别的助手验收找问题」。普通直接发送应在点击后同时显示文字和草稿图片预览；上传和新会话创建继续进行，服务器确认时仍显示同一条消息。上传失败时恢复原草稿供重发。验收从点击计时到图文首帧，并观察正式消息交接有无重复或短暂消失。

<a id="chat-attachment-send-01"></a>

## 对话框 → 发送附件

**2026-11-29 当前定义与发布状态：** 错误位置统一按[系统提示需求表](../FEAT-001/对话框—系统提示.md)，不在气泡正文显示；下方 11-27 的“待确认”和气泡小字调查保留为当时记录。该展示修改已发布，未新增线上界面验收。

- **序号：** CHAT-ATTACHMENT-SEND-01（FEAT-003）。本次样例只核查子项“附件已过期，请重新选择文件”。
- **功能入口：** 普通单聊或员工主对话 → 输入框的“添加文件” → 选文件 → 点“发送”（有任务运行时为“插入发送”）。仅用同一输入框的“加入等候队列”分支对照提示位置。
- **前端文件：** [ChatWorkspace.tsx](../../../../ui-feishu/src/components/ChatWorkspace.tsx#L156) 将 `prepareSend` / `sendMessage` / `queueMessage` 传给 [ConversationComposer.tsx](../../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L420)；选档入口 [AttachmentDraft.tsx](../../../../ui-feishu/shared/features/attachments/components/AttachmentDraft.tsx#L15)，草稿与上传入口 [useAttachmentDraft.ts](../../../../ui-feishu/shared/features/attachments/hooks/useAttachmentDraft.ts#L71)、[attachmentApi.ts](../../../../ui-feishu/shared/features/attachments/data/attachmentApi.ts#L4)。
- **用户原话：** “重点不是复现，而是看看目前涉及的触发代码，更相关其他涉及代码，有没有让这段报错提示的代码生效。”
- **原话日期：** 2026-11-27，本次任务转述的用户澄清；明确本次凭源码核查可达性，无需造过期实测。未替代既有产品决定。
- **产品预期体验：** 已确认：公网选文件即直传，仍可输入或移除；点发送即显示正文及草稿图片，确认后沿用同一气泡；上传失败可回到原草稿；本地入口点发送才保存。原件继续按本页 11 月 9 日和 11 月 20 日决定交付。按 [CHAT-BUBBLE-01](../FEAT-001/对话消息气泡内的状态提示.md)，正文气泡内不应附加提示；过期后应在哪个气泡外位置告知、是否沿用现有文案，待确认。
- **产品逻辑流程：** 选文件 → 按入口选择公网直传或本地发送时上传 → 用户发送 → 电脑接收、校验和保存原件 → 按既有协议交给助手。普通对话运行中默认插入发送，显式选队列才入队；参见 [11 月 18 日发送决定](../FEAT-001/item.md#f001-696b7ed44)。取消跨配置发送保留草稿；明确失败后的内容、附件和失败原因保留规则见 [11 月 1 日决定](../FEAT-001/item.md#f001-540c4e6ae)，失败原因的保留不决定它的展示位置。
- **涉及文件：** 前端发送与回执见 `useProjectConversations.ts`、`executionApi.ts`、`http.ts`、`useCodexExecution.ts`、`optimisticMessage.ts`、`useConversationSession.ts`、`ConversationView.tsx`；后端见 `remote-room-demo.mjs`、`system-routes.mjs`、`cos-attachments.mjs`、`media-service.mjs`、`conversation-message-routes.mjs`、`request-handler.mjs`。关键函数、行号及分支见下表。
- **最后代码更新日期：** 2026-11-27，`39f0f61d` 调整发送前模型校验和后端运行前检查；过期判断本身为 2026-11-20 的 `93db32a5`，气泡失败小字的当前分支为 2026-11-23 的 `6d1573c2`。本次只补文档。
- **助手检查代码评价：** 2026-11-27，核对 `develop@39f0f61d` 及当时工作区。**公网单聊直接发送：源码可生效**，真实控件能生成并保留符合条件的云附件编号，接收端 410 可传到气泡小字。**本地直传、已命中本地原件、未发出消息请求：到不了该过期分支**；模型切换失败和不确定回执等条件会挡住气泡小字。源码中的气泡位置与已确认的气泡展示定义不符。
- **用户体验评价：** 2026-11-27，本次有核查范围澄清，无这句过期提示的用户体验记录。11 月 20 日用户反馈过公网附图点击发送的体验割裂，见[相关复盘](../../reviews/傻逼程序员表.md#L13)；[同日验证记录](updates.md#L55)中的真实 COS 群聊交付和公网普通新对话图片发送只支持正常上传、发送路径。11 月 27 日的[气泡截图](../FEAT-001/对话消息气泡内的状态提示.md)记录的是渠道错误。当前线上是否已实际显示这句过期提示，证据不足。

### 子项：“附件已过期，请重新选择文件”源码证据

| 核查步骤 | 函数与行号 | 本步如何影响提示 |
| --- | --- | --- |
| 1. 实际选择 | [AttachmentDraft.tsx:15–29](../../../../ui-feishu/shared/features/attachments/components/AttachmentDraft.tsx#L15) `AttachmentButton`；[ConversationComposer.tsx:420、495](../../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L420)；[useAttachmentDraft.ts:39–68、71–91](../../../../ui-feishu/shared/features/attachments/hooks/useAttachmentDraft.ts#L39) `start`、`addFiles` | 文件控件的 `onChange` 进入 `addFiles`；最多 6 个、每个不超过 20 MiB。选中即启动上传任务；已存在的任务直接返回原 Promise。 |
| 2. 是否走云附件 | [attachmentApi.ts:4–30](../../../../ui-feishu/shared/features/attachments/data/attachmentApi.ts#L4) `uploadAttachment`；[remote-room-demo.mjs:83](../../../../windows/scripts/remote-room-demo.mjs#L83)；[cos-attachments.mjs:10–23、39–47](../../../../windows/server/cos-attachments.mjs#L10) `loadCosAttachments`、`plan`；[system-routes.mjs:239–250](../../../../windows/server/routes/system-routes.mjs#L239) `createSystemRoutes` | HTTPS 且有 `crypto.subtle` 才会算 SHA-256 并请求上传计划；服务端加载 COS 且请求 `Origin` 精确匹配才签发含 `issued=Date.now()` 的 `cos.` 编号。浏览器 PUT 成功才交还该编号。HTTP、无加密 API 或计划返回 `direct: true` 时，等点击发送再 POST 到本机上传，返回本地编号。计划或 PUT 抛错不会自动改走本机。 |
| 3. 上游能否交出过期编号 | [useAttachmentDraft.ts:30–44、57–69、93–98、124–145、153–178](../../../../ui-feishu/shared/features/attachments/hooks/useAttachmentDraft.ts#L39) `start`、`uploadAll`、`prepareMessageAttachments`；[ConversationComposer.tsx:277–296](../../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L277) `submit` | 能：页面与该草稿仍保留时，PUT 可以在刚选文件时成功，超过 24 小时才点发送。`uploadAll` 复用已完成的上传任务，不查编号年龄也不重新签发；服务器拒绝发送后，`restoreFiles` 还会把已上传的 `MediaFile` 原样回填。关闭或卸载草稿会清理任务。签名 PUT 的时限约 15 分钟（`cos-attachments.mjs:26–28`），和已经成功 PUT 后的 24 小时接收门限是两件事。 |
| 4. 是否真的发出消息请求 | [ConversationComposer.tsx:115–122、234–242、265–308、488–495](../../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L234) `submit`；[useProjectConversations.ts:224–242、279–295、328–425、453–472](../../../../ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts#L328) `prepareSend`、`sendDirectMessage`、`sendMessage`；[useCodexExecution.ts:157–182](../../../../ui-feishu/shared/features/execution/hooks/useCodexExecution.ts#L157)；[executionApi.ts:31–39](../../../../ui-feishu/shared/features/execution/data/executionApi.ts#L31) | 禁用、无内容、重复提交、未选中对话、发送准备被拒或跨配置取消都会挡在请求前；入队、`/goal` 走各自入口，编辑需先通过撤销检查。直接发送先建本地消息，等真实线程及上传，必要时提交模型设置，成功后用上传返回的 ID 请求 `POST /api/session/message`。线程创建或上传在 `finishUpload` 尚未完成时抛错，会移除本地气泡并回到输入区报错；模型准备拒绝也可能在请求前结束。 |
| 5. 接收与提前返回 | [conversation-message-routes.mjs:48–65、88–106、127–150](../../../../windows/server/routes/conversation-message-routes.mjs#L48)；[cos-attachments.mjs:49–85](../../../../windows/server/cos-attachments.mjs#L49) `resolveIncoming`、`resolve`、`receive`；[media-service.mjs:217–226、299–304](../../../../windows/server/media-service.mjs#L299) `findUpload`、`resolveMany` | 路由先接收附件，随后才分普通发送、插入及员工发送。ID 去重并最多取 6 个；没有 `cos.` 直接查本地。云服务未配置、编号验签不通过会先拒绝；相同文件名和摘要命中已登记且仍在磁盘的原件则提前返回。因此必须是有效签名的云编号、本地未命中且 `Date.now() - issued > 86400000`，才抛 410 和目标原文。过期判断早于 COS GET；未过期才取回并校验保存（`media-service.mjs:193–207`）。 |
| 6. 异常、HTTP 与回执 | [conversation-routes.mjs:108–115](../../../../windows/server/routes/conversation-routes.mjs#L108)；[request-handler.mjs:101–120](../../../../windows/server/request-handler.mjs#L101) `createRequestHandler`；[conversation-message-routes.mjs:153–175](../../../../windows/server/routes/conversation-message-routes.mjs#L153)；[http.ts:69–77](../../../../ui-feishu/shared/shared/api/http.ts#L69) `requestJson`；[useCodexExecution.ts:213–240](../../../../ui-feishu/shared/features/execution/hooks/useCodexExecution.ts#L213) `sendMessage` | 410 在 `submissionStore.begin`、`publishSubmitted` 和发送内层捕获之前抛出；外层返回 HTTP 410 和 JSON `error` 原文。这次首次提交没有服务端回执记录，查询返回 `unknown`。前端 POST 将原文作为 `Error`；查回执后，`unknown`（或回执查询失败）且请求未中止、异常不是 `TypeError` 时，仍返回 `failed` 和原文。若已有接受回执则按接受处理，失败回执可提供自己的原因；回执 pending、请求已中止或网络 `TypeError` 在没有失败回执时走不确定确认，先不写此提示。 |
| 7. 写入和最终可见 | [useProjectConversations.ts:298–324、355–361、397–425、740–746](../../../../ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts#L355) `updateDelivery`、`reconcileMessage`；[optimisticMessage.ts:49–51](../../../../ui-feishu/shared/features/conversations/state/optimisticMessage.ts#L49) `deliveryPatch`；[useConversationSession.ts:103–104](../../../../ui-feishu/shared/features/conversations/hooks/useConversationSession.ts#L103)；[ConversationView.tsx:91–111、147–153、380–389](../../../../ui-feishu/shared/features/conversations/components/ConversationView.tsx#L106) `Message` | 确定失败时按本地消息 ID 写入 `deliveryState=failed` 和 `deliveryError`；本句不符合占用分类。消息页实际渲染此消息，且不是执行占位、`modelSwitchState !== "failed"`，就显示为正文下方的小字。仍在切换的状态可被 [settleSwitch](../../../../ui-feishu/shared/features/conversations/model/providerSwitch.ts#L5) 置为失败并隐藏小字；已被接受事件处理的提交不再打失败补丁。失败后输入框恢复已上传附件和文字；[原消息重试](../../../../ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts#L443)也沿用原附件 ID，未命中本地时重试本身不会刷新过期编号。 |
| 8. 同一错误的其他入口或位置 | [follow-up-queue-routes.mjs:25–39、54–60](../../../../windows/server/routes/follow-up-queue-routes.mjs#L25)；[useFollowUpQueue.ts:21–41、49–66](../../../../ui-feishu/shared/features/conversations/hooks/useFollowUpQueue.ts#L21) `run`、`enqueue`；[ChatWorkspace.tsx:134–142](../../../../ui-feishu/src/components/ChatWorkspace.tsx#L134)；[system-routes.mjs:252–259](../../../../windows/server/routes/system-routes.mjs#L252) | 显式入队也先解析云附件：过期则不入队，清除临时队列项，同一对话的当前请求可在队列区域显示错误，不写直接发送的 `deliveryError`。读取云附件预览或下载也可进入同一接收函数：若提前取回并保存成功，后来发送会命中本地而跳过过期判断；读取失败本身没有写入消息发送状态的路径。正常图片草稿、发送缩略图优先用[本地预览](../../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L64)，所以预览并不必然提前下载。 |

**执行详情也有展示门槛。** [useCodexExecution.ts:14–28、220–234](../../../../ui-feishu/shared/features/execution/hooks/useCodexExecution.ts#L220) 在执行状态版本仍匹配时也写入 `detail`。空闲发送失败以 `idleStatus` 为底，既没有开始时间也没有 notices；[executionHandoff.ts:4–7](../../../../ui-feishu/shared/features/conversations/state/executionHandoff.ts#L4) 因此不显示工作过程。运行中插入确定失败只更新 detail、保留原阶段；[ExecutionTimeline.tsx:44–47、96](../../../../ui-feishu/shared/features/execution/components/ExecutionTimeline.tsx#L44) 只有终止异常状态才从 detail 生成提示。执行详情因此不是气泡小字被抑制时必定可见的替代入口。

**本次审核终点：** 从“添加文件”核对到点击“发送”后是否能显示这句原文；以各分支的可达性和最终渲染条件为证据。核对了两张复盘表中的公网附图、从点击发送一路查结果和气泡范围案例（含 BUBBLE-20261127-01）。无产品代码改动，本次未造过期附件、未发布。

<a id="chat-attachment-receive-failures"></a>

### 2026-11-27 补充核查：发送附件的其余接收失败

沿用上面十一项原话、产品定义和[真实选择／上传／发送链路](#chat-attachment-send-01)。本次扩展的是源码证据，过期子项沿用已验收样例。**最后代码更新：** 下列 COS 接收条件见 2026-11-20 `93db32a5`；消费它的发送显示分支见各操作。**助手检查代码评价（2026-11-27）：** 下表。**用户体验评价（2026-11-27）：** 无下列三句的当期线上体验反馈；历史正常上传的证据不能替代这些失败场景。

| 子项 | 上游、条件与结论 |
| --- | --- |
| “电脑未配置云附件接收服务” | [resolveIncoming:78–85](../../../../windows/server/cos-attachments.mjs#L78) 在收到 `cos.` ID、而启动时 [loadCosAttachments:10–18](../../../../windows/server/cos-attachments.mjs#L10) 因缺配置得到 null 时先抛 503。**同一未配置服务的正常新选档被挡住**：上传计划直接返回 `direct: true`，只产生本机 ID。**旧草稿可生效**：早先计划和 PUT 在 COS 启用时完成，页面保留该编号，后来接收请求由无 COS 的新服务处理。没有配置变化后的线上体验证据。 |
| “附件编号无效” | [plan:39–47、receive:49–53](../../../../windows/server/cos-attachments.mjs#L39) 计划签发、浏览器只在 PUT 成功后原样交回编号，格式或签名不符抛 400 并早于过期／本地命中。**正常同一配置被挡住**；若先前保留的是旧签名，但后端使用另一签名配置接收，真实草稿仍能触发。无旧草稿配合变化的线上证据。 |
| “电脑取回附件失败，请重试发送” | [receive:54–69](../../../../windows/server/cos-attachments.mjs#L54)：验签通过、未命中本地、未超过过期门限时才 GET。**可生效**：真实 PUT 曾成功，但后续对象不可取、GET 非 2xx 或 `content-length` 与签发大小不同。GET 自身抛出的超时／网络异常不经过此固定句；后续 [media.upload:193–214](../../../../windows/server/media-service.mjs#L193) 内容摘要错误也走自己的异常。云端 PUT 阶段失败只到上传反馈，未产生发送所需 ID。 |

单聊 POST 接收在登记回执前抛出，按[单聊传播与显示门槛](../FEAT-001/发送与历史的失败提示.md#chat-send-failure-01)可写气泡；队列在入队前抛出，只走[队列区域](../FEAT-001/发送与历史的失败提示.md#chat-queue-dispatch-01)；群聊在保存人类消息前抛出，由[群聊发送](../FEAT-002/item.md#group-send-failure-01)的本地失败行及输入区承接。目标附件走 [Goal 自己的反馈](../FEAT-018/item.md#goal-set-feedback-01)。取回预览失败不写发送状态；见上方样例。动态接收异常沿同一接口传播，仍受各操作的回执、线程和渲染门槛约束。

<a id="chat-attachment-card-01"></a>

## 消息页（或“对话文件”）→ 查看已发送附件卡

- **序号：** CHAT-ATTACHMENT-CARD-01（FEAT-003 附件展示补充）。
- **功能入口：** 从“添加文件”发送实际文件，随后在该消息或“对话文件”看附件卡；桌面悬停可看到原生 title。
- **前端文件：** [ConversationComposer.tsx:277–308、420](../../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx#L277)、[ChatWorkspace.tsx:151](../../../../ui-feishu/src/components/ChatWorkspace.tsx#L151)、[ContentRenderer.tsx:262–341](../../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L262) 的 `Block` 和 `ContentRenderer`。
- **用户原话：** 本页 2026-11-09 原始文件传递：“可以接受到我的服务器端，再对其进行分析。你理解吗？而不是直接提取内容”（节录）；提示范围按 [CHAT-BUBBLE-01](../FEAT-001/对话消息气泡内的状态提示.md#bubble-source-audit)。
- **原话日期：** 2026-11-09、2026-11-27。
- **产品预期体验：** 保存并交付原文件，附件正文、文件名与下载入口照常；气泡内附加提示遵守 CHAT-BUBBLE-01。是否另有位置保留附件检查信息、是否对“对话文件”页另行展示待确认。四种固定小字为源码观察。

2026-11-30 用户决定：“2、3 先保持现状。下次我提到了再改。”附件卡和“对话文件”页的检查信息保持原样。等用户再次提及此项再改，不列入当前待决清单。

- **产品逻辑流程：** 选文件、发送，原件交模型按需要读取；阅读时保持附件的正文类型、原件链接及下载。上传扫描的状态既不证明助手已读，也不是消息送达反馈。
- **涉及文件：** [attachment-content-service.mjs:57–98](../../../../windows/server/attachment-content-service.mjs#L57)、[media-service.mjs:136–214](../../../../windows/server/media-service.mjs#L136)、[optimisticMessage.ts:13–24](../../../../ui-feishu/shared/features/conversations/state/optimisticMessage.ts#L13)、[content-blocks.mjs:134–142、226–244](../../../../windows/server/content-blocks.mjs#L134)，以及下述传递分支。
- **最后代码更新日期：** 检查服务最后提交 2026-08-10 `2e07ffb`；相邻媒体与发送预览路径最后更新 2026-11-20 `0a9ed5a`。本轮只记录。
- **助手检查代码评价：** 2026-11-27，四个状态由真实上传检测产生；是否进小字取决于媒体类型、产生时是否为本机元数据、历史重建是否仍能取到状态。
- **用户体验评价：** 2026-11-27，无四种小字的独立线上体验证据；先前附件交付验收只证明原件路径与预览。

**数据如何到卡片。** [真实附件入口](#chat-attachment-send-01) → 本机 `POST /api/uploads` 或 COS 取回 → [media.upload:193–214](../../../../windows/server/media-service.mjs#L193) 读字节、保存、调用 `inspect`，将 `status/error` 写为 `readStatus/readError` 并公开。直接本地上传返回带状态的 MediaFile，`finishUpload` 更新本地乐观 blocks；[messageContentBlocks:13–24](../../../../ui-feishu/shared/features/conversations/state/optimisticMessage.ts#L13) 按 MIME 选渲染类型。COS 浏览器得到的 plan.file 无这些字段；服务端取回后才有，单聊 [publicAttachment:7–15](../../../../windows/server/routes/conversation-routes.mjs#L7) 与 [publishSubmitted:93](../../../../windows/server/routes/conversation-message-routes.mjs#L93) 会带给其他监听页面。发送页面 [useProjectConversations.ts:750–761](../../../../ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts#L750) 先只更新时间，再尝试同 ID add；[conversationStore.ts:362–367](../../../../ui-feishu/shared/features/conversations/state/conversationStore.ts#L362) 已有同 ID 或提交号会跳过 add，因此发送端乐观卡不靠 SSE 补状态。队列 [publicAttachment:6–12](../../../../windows/server/routes/follow-up-queue-routes.mjs#L6) 和群聊 [送入仓库:234–244](../../../../windows/server/routes/group-routes.mjs#L234) 会去掉该字段；本地上传时的群聊／队列待发送草稿可短暂有它，正式消息或队列项不靠这些接口带回。

| 子项 | 上游能否产生，最终能否显示 |
| --- | --- |
| “已读取” | **可生效**：已保存非空 Markdown／文本符合扩展名及大小、内容检查，或 DOCX 解析有正文；[inspect:84–90](../../../../windows/server/attachment-content-service.mjs#L84) 返回 ready。普通文件卡可见，表示 Negus 附件检查读到了文本；[inputFromAttachments:186–209](../../../../windows/server/app-server-conversation-store.mjs#L186) 仍只给普通文件引用，不将检查生成的正文拼给助手。 |
| “原生附件” | **生产者可生效，常规即时渲染被挡住**：[inspect:69–76](../../../../windows/server/attachment-content-service.mjs#L69) 按原生扩展名或 image MIME 设 native；常见图/音/视频 MIME 由前端输出 image/audio/video，`Block:269–280` 提前返回，故不显示小字。**历史有条件可生效**：普通视频可由 `inputFromAttachments` 以文件引用写入原生历史（它只排除图、音），旧记录复原时 [userBlocksFromContent:238–243](../../../../windows/server/content-blocks.mjs#L238) 明确生成 file block；同进程此前已检查且 `register` 命中带 native 的原媒体元数据时，就会进入文件卡小字。 |
| “暂未解析” | **可生效**：例如普通 PDF 或 ZIP 通过上传，但扩展名不在检查的文本、DOCX、原生集合；[inspect:78–81](../../../../windows/server/attachment-content-service.mjs#L78) 返回 unsupported，文件卡显示，悬停为检查理由。附件仍可按普通文件引用交给助手。 |
| “读取失败” | **可生效**：文件先成功上传，检查时空正文、超出检查上限、非可读文本、DOCX 解析失败、或检查文件状态异常时返回 failed [readText:50–54、inspect:58–67、84–94](../../../../windows/server/attachment-content-service.mjs#L50)。例如小于上传上限但超过 8 MiB 的文本能到这里；上传过早失败没有这张状态卡。`path.resolve("")` 也会返回当前目录，所以不能用“附件路径为空”的固定分支证明正常上传可达，实际会先走 stat／文件判断。 |

**重开和悬停。** [mediaBlock、userBlocksFromContent](../../../../windows/server/content-blocks.mjs#L226) 从历史文件引用重新调用 `registerMedia`；[media-service.mjs:136–186](../../../../windows/server/media-service.mjs#L136) 仅在同 ID、签名和 MIME 匹配缓存时可复用已检查状态；重启 `restoreUploads`、登记新媒体不重新检查，缺字段时无小字。模型失败账本 [messageAttachments:29–35](../../../../windows/server/model-execution-records.mjs#L29) 不保留检查状态或错误，补出的发送失败记录也不是附件小字来源。[ContentRenderer:282–299](../../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx#L282) 须实际进入普通文件分支且匹配四种 readStatus 才渲染 `<small>`；同一元素的 title 优先用动态 readError，否则用状态文案。展开图片、音频、视频或无状态时没有该悬停元素；这些路径和 `deliveryError` 独立。

<a id="content-preview"></a>

### 消息列表摘要、输入框预览、对话正文（CONTENT-PREVIEW-01，2026-11-30）

| 操作入口 | 当前有效定义 | 界面文件 |
|---|---|---|
| 在消息列表看最新消息 | 保留正文、链接标题及按顺序出现的 [图片]、[文件] 文件名、[代码块]；转换后才截断。 | ConversationRows.tsx、taskNotice.ts |
| 引用、附图或选文件后看输入框 | 引用显示可读预览，实际引用不因显示而改写；选中的附件继续使用上方现有预览区。代码在编辑时保留原文和缩进。 | QuoteDraft.tsx、ConversationComposer.tsx、AttachmentDraft.tsx |
| 发送后看对话正文 | 使用原链接、图片、文件卡及已有 Markdown 代码渲染；带标题的任务链接可打开。 | ContentRenderer.tsx |

用户原话：“图片对应图片，然后文件也对应文件，然后甚至我觉得代码块也可以对应代码块。”“这个位置就是我们的文件预览区。”11-30 确认先不做富文本代码编辑器。本条补充列表最新摘要及附件展示，不替代原始文件传递和已有摘要优先级。共用涉及文件：windows/server/content-blocks.mjs（消息内容块）、windows/server/content-preview.mjs（可读文本和文件名称）；最后代码更新、助手验收与用户体验分别记录在 updates.md。

2026-12-06 图片附件预览：用户原话：“有时又能正常显示图片有时又变成文件。” 查看旧消息或新回复时，图片文件卡直接显示一次图片，可点开大图并保留下载；普通文件卡不变。补充 CHAT-ATTACHMENT-CARD-01，不改变附件检查信息。原因：普通图片块已走 RenderedImage，助手通过 ::file 交付的图片进入文件块。前端共用入口：ContentRenderer.tsx 的 Block。

2026-12-12（工具预览部分由 12 月 18 日决定替代）· “产品分析”10:44 回复，用户原话：“看看这个问题，图片显示两次。”“可以快速完成修改直接上线”。补充 12 月 6 日的图片单次展示规则：同一回复中工具预览与正式图片附件内容一致时仅保留正式附件，支持放大、下载；独立预览和不同内容的图片保留。历史合并入口为 windows/server/jsonl-conversation-store.mjs，沿用 ContentRenderer 既有附件卡。

2026-12-18 · 用户要求“那些旧图片的样式格式是对的吗？不是对的就不要显示，直接上线。”“为什么要隐藏？直接删掉不就好了？” 已删除从工具检查记录自动附图的入口。旧消息和新消息都只展示正式交付的图片。历史解析见 `windows/server/conversations/rollout-messages.mjs`，回归见 `windows/tests/jsonl-conversation-media.test.mjs`。

2026-12-18 · 气泡图片缩略图（`IMG-BUBBLE-THUMB-01`）：用户原话：“我的要求是，消息气泡中是很小很小的缩略图，点开之后就是正常的WebP格式，然后可以点击保存，保存就是WebP格式，点击下载原图就是原图的格式。很难理解吗？现在是这样子吗？确认一下。”“甚至不用单独一个很小很小的缩略图，只要把我们的WebP转成显示的就可以。” 2026-12-19 用户纠正：“看一下现在消息气泡中图片展示的问题，又误解我之前的意思”。

当前有效定义：消息气泡中只显示约 100 像素的小缩略图，保持原图比例；用户发送图片和助手通过 `::file` 交付的图片都直接复用同一套图片缩略图渲染。缩略图请求已有 320 像素 WebP 预览缓存（`preview=1`），按 12 月 20 日可见加载规则，进入可视区域后并行预加载 2048 像素 WebP 大图（`preview=display`）；大图底部“保存图片”保存 WebP，“下载原图”下载原格式原件。气泡内不再为图片套用文件卡、文件名或单独下载按钮，普通文件卡保持原样。此条修正 2026-12-06 图片文件卡的展示形态，保留单次展示、大图查看与下载能力。

前端文件：`ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx`（`MessageBody`、`ImageGallery`）、`ContentRenderer.module.css`（`.imageGallery*`）、`RenderedImage.tsx`（缩略图用 `preview=1`，大图用 `preview=display`）；媒体服务沿用 `windows/server/media/media-service.mjs` 的已有 320 像素 WebP 预览缓存、2048 像素 `preview=display` 与 `download=1`。

2026-12-19（大图请求时机由 12 月 20 日可见加载规则替代）· 图片加载速度纠正：用户原话：“现在对话中的图片加载为什么这么慢？我们之前的速度优化的还在吗？？？？” 原因：12-18 的缩略图改动把气泡图片地址从 320 像素 WebP 预览（`preview=1`）改成了 2048 像素大图 WebP（`preview=display`），绕过了之前的缩略图缓存。同一对话 39 张图实测：320 像素缩略图合计 234,142 字节，大图合计 10,347,796 字节，约 44.2 倍。现已恢复快路径：气泡只请求 `preview=1`，点击后才请求 `preview=display`；“保存图片”仍为 WebP，“下载原图”仍为原格式。

验收（2026-12-19）：隔离实际组件在桌面和 390px 宽度验证 2:3、3:2、1:1 四图；缩略图分别为 67×100、100×67、100×100，无图片文件卡，普通 PDF 文件卡不变；点击前只请求 `preview=1`，点击后才请求 `preview=display`，按钮为“保存图片”“下载原图”。线上原对话 `01a2281b-f7a8-78c2-94cc-fe10a0a6ebbf` 实测旧四张仿拍图缩略图为 67×100，无文件卡，点击前无 `preview=display` 请求，点开为 2048 像素 WebP；媒体接口返回 WebP 与原件。前端已发布 `feishu-mxtyft8c`，后端未重启。

<a id="image-send-webp"></a>
### 2026-12-12 · 用户与 Negus 发送图片：默认 WebP，可选原图

用户原话：“不只是对话中，用户发送图片和 negus 发送图片都要。”“可以，按你说的来吧。先更新需求表。”后一条确认按是否提供原图区分，取代按电脑和手机区分的备选方案。

| 操作 | 有效定义（收发已上线，按钮见下方确认稿） |
|---|---|
| 用户在浏览器中将图片放进输入框 | 立即本地预览并开始本机压缩；默认不勾选“附带原图”。默认发送仅传 WebP，接收方可看、保存 WebP，无“下载原图”。不后台补传原件，事后需要原件由发送者补发。 |
| 用户主动勾选“附带原图”并发送 | 发送 WebP，同时提供原文件。原件上传完成后才显示“下载原图”，保存原文件名和字节。 |
| Negus 发送图片 | 默认只发送 WebP；已有服务器原件保留，接收方主动下载时才传原文件。不依赖发送设备在线。 |

范围：本条替代 11 月 9 日、11 月 20 日定义中对**默认发送图片原件**的要求；保留点击即显示同一图文气泡的体验。普通附件和 FEAT-025 接口原文件读回规则不变。原图分辨率用于选择缩放幅度，不放大小图；2048 像素和质量 95 是测试候选，未定为上线参数。
涉及入口：沿用本页 CHAT-ATTACHMENT-SEND-01 的草稿和上传链路，以及 ContentRenderer.tsx、media-service.mjs 的图片展示和下载入口。
验收：按浏览器能力覆盖不同屏幕（含电话手表等小屏）和编码路径，选图立即发送，检查出站请求只有 WebP；勾选后核对下载文件与原件字节；Negus 发图时确认看图只传 WebP，点击原图才传原件。
研发评价（2026-12-12）：已有编码样本，手机端发送时延待实测。用户评价（2026-12-12）：已确认方案，无新版实操反馈。

2026-12-12 范围澄清：用户原话：“哪怕是电话手表，能用浏览器，理应都要适配好！”替代仅以手机、电脑列举适配和验收范围的表述。所有通过浏览器访问 Negus 的设备均在范围内，按实际能力适配，不按设备类别设置不同发图规则。

<a id="image-controls"></a>
#### 图片操作按钮的位置与样式

- 发送端：[ConversationComposer.tsx](../../../../ui-feishu/shared/features/conversations/components/ConversationComposer.tsx)、[GroupComposer.tsx](../../../../ui-feishu/shared/features/group-chat/components/GroupComposer.tsx) 共用 [AttachmentDraft.tsx](../../../../ui-feishu/shared/features/attachments/components/AttachmentDraft.tsx)、[AttachmentDraft.module.css](../../../../ui-feishu/shared/features/attachments/components/AttachmentDraft.module.css) 的“附带原图”。勾选作用于本次整批图片，状态由 [useAttachmentDraft.ts](../../../../ui-feishu/shared/features/attachments/hooks/useAttachmentDraft.ts) 管理。
- 查看端：[ContentRenderer.tsx](../../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx)、[ContentRenderer.module.css](../../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.module.css) 共用大图底部的“保存图片”（WebP）和有原件时的“下载原图”。
- 沿用[收发规则](#image-send-webp)。对照单张及多张、勾选再取消、窄屏下按钮与预览的间距。
- 2026-12-12 产品分析对话原话：“我觉得统一吧，如果需要单独再上传的话，就单独再点选发送就好了”。沿用整批勾选。按[前端先审核](../PM-004/item.md#frontend-preview)在独立副本分别渲染现版和候选版，并排核对按钮、下载图标及文件样式。此流程替代此前的预览建议，具体样式待审。

2026-12-12 用户反馈（待优化）：用户原话：“你刚才的图片压缩功能，后续还要优化前端按钮位置和样式，记录一下”。后续调整图片压缩相关按钮的位置和样式，具体布局和视觉方案待确认。保留现有图片收发规则。

**2026-12-12 · 图片按钮首版确认，研发已验收，待独立质审。** 产品分析对话，用户原话：“先这样吧，然后接着之后可能还要再稍微调一下，就是我们做好整理，然后做好共用就可以了。”以[对比图右侧](../../../../output/image-controls-20261212/current-vs-proposal.png)取代上方按钮位置与样式待确认的状态，后续可继续调整。

- 发送端共用附件预览。预览下方左侧显示已选图片数，右侧为整批“原图”勾选项。查看端将“保存图片”和“下载原图”移到底部，前者保存 WebP，具备原件时显示后者。附件卡、下载图标及操作样式优先复用。沿用现有文件检查状态和收发规则。
- 验收：从单聊和群聊选图，核对单张、多张、混合文件、勾选与取消、清空和发送后重置。查看有无原图的两种大图，核对保存与下载内容、关闭和文件卡下载。对照窄屏与桌面，检查长文件名和按钮遮挡。技术实施后由风控质量审核实际改动与验证证据。

- 研发实施与评价（2026-12-12）：按确认稿整理上述四个组件及样式文件；单聊、员工对话复用 ConversationComposer，群聊复用同一附件预览。文件卡沿用真实检查状态；两个下载入口共用 Download 图标。沿用原上传、下载、关闭及重置链路。
- 隔离控件验收（2026-12-12）：直接加载 develop 组件，发送回调接本地隔离媒体服务和附件检查服务。240、320、390、1280 像素宽实点选择、勾选、取消、移除、发送及再选；两图加一份文本只计两图。查看大图、点保存、下载原图和文件卡、关闭均通过。WebP 实际解码，原图和文本下载逐字节一致；240 像素双按钮与图片、关闭键互不遮挡。[浏览器测量与下载记录](../../../../output/image-controls-20261212/acceptance/results.jsonl) · [发送截图](../../../../output/image-controls-20261212/acceptance/group-390-draft.png) · [窄屏文件卡](../../../../output/image-controls-20261212/acceptance/group-240-file.png) · [窄屏双按钮](../../../../output/image-controls-20261212/acceptance/single-240-viewer.png)。
- 用户评价（2026-12-12）：已确认对比稿右侧；此轮实施尚无用户实操反馈。工作区未发布，下一步独立质审。

**2026-12-12 · 编辑等候消息后混选图片（原质审 2905c1a9-4957-4d17-9fb1-b8c93d8bb86c 补修）。** 用户原话：“计数含所有可见图片，原图勾选只作用于本批新选可上传原件的本地图，已上传图按原方式交付”。这条澄清整批选择在恢复草稿中的适用范围，其他收发规则不变。仅恢复图时保留计数、隐藏勾选；恢复替换草稿或移除最后一张本地图时清除旧勾选，仍有本地图则保留选择。

研发复验（2026-12-12）：从隔离的真实等候气泡点“重新编辑”，修前混选断言失败；修后仅恢复图计 1，新增图计 2，逐次移除本地图验证保留及清除勾选，再选新图未勾选。实际点击发送后，隔离上传接口仅收到一次 WebP，返回的附件保留旧图编号和 URL。[定向回归](https://github.com/sukiandfds/negus/blob/9c9c361df566deb7b8ede2b1287821fd4728c5e5/ui-feishu/validation/queued-image-browser.test.mjs) · [请求和交付附件凭据](../../../../output/image-controls-20261212/acceptance/queued-image.json)。待原质审复核；未发布。

<a id="pdf-compression"></a>
## 对话附件 → PDF 压缩（后续开发）

- **序号：** CHAT-PDF-COMPRESS-01
- **功能入口：** 对话中的 PDF 附件。触发位置待讨论。
- **前端文件：** 候选入口为 [AttachmentDraft.tsx](../../../../ui-feishu/shared/features/attachments/components/AttachmentDraft.tsx)、[ContentRenderer.tsx](../../../../ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx)。
- **用户原话：** “然后你提醒了我，PDF其实我们可以也其实进行一个压缩，这个之后列入之后开发的内容吧。”
- **原话日期：** 2026-12-12，产品分析对话。
- **产品预期体验：** 减小 PDF 体积。自动或手动、原件与压缩件如何提供，留待后续确认。
- **产品逻辑流程：** 后续讨论压缩时机、质量、收益不足或失败时的处理，并核对[原附件交付规则](#chat-attachment-card-01)。
- **涉及文件：** 评估复用[已有 PDF 压缩工具](../../../../windows/server/tool-guides/pdf-compress/scripts/compress.py)及[附件上传入口](../../../../ui-feishu/shared/features/attachments/data/attachmentApi.ts)，具体改动范围待定。
- **最后代码更新日期：** 本项仅登记。
- **助手检查代码评价（2026-12-12）：** 已定位现有工具，待评估对话集成和样本质量。
- **用户体验评价（2026-12-12）：** 用户要求列入后续开发，具体体验待讨论。

<a id="qa-1214"></a>

## 2026-12-14 质量审查汇总

- **现状：** 本机 MCP 实测 message_submit 附件（quality-review.txt）→ file_read 返回原文一致 → message_get 的 blocks 含 type=file → message_file_get 导出成功。前端图片/文件/Mermaid 渲染未在浏览器验证。
- **涉及文件：** windows/server/media/{media-service,cos-attachments,attachment-content-service}.mjs；windows/server/conversations/{content-blocks,content-preview,attachment-input}.mjs；windows/server/external-assistant/{file-tools,history-tools}.mjs；ui-feishu/shared/features/attachments/*；ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx；ui-feishu/shared/components/MermaidBlock.tsx。
- **共用与差异：** MCP file_upload/message_submit 调 media-service 与 conversations/routes；附件展示共用同一 content-blocks 数据。
- **审查记录：** [实测报告](../../../../work/quality-review-20261214/report.md) · [模块审核](../../../../work/quality-review-20261214/module-plan.md) · [独立报告](../../../../work/quality-audit-20261214/质量审查报告.md)

### 2026-12-19 · 公网对话图片查看加速

用户原话：“让公网看图时，气泡缩略图（320px WebP）和点开后的 WebP 大图（最大 2048px）优先从腾讯云 COS/CDN 加载；用户上传图片、助手生成传回的图片和历史图片都覆盖，未命中 COS 时回退本机 `/api/media`。”

- 用户体验评价（2026-12-19） 公网点开助手图片等待过久，曾出现缩略图 60 秒未显示。
- 网页 RenderedImage、usePreviewUrls 经受保护的 POST /api/media/previews 批量取短期签名。12 月 20 日起按图片进屏预加载大图。保存 WebP、下载原件沿用本机入口。MCP message_file_get、file_read 继续与网页共用 media-service.mjs 的媒体登记、createPreview 和原件。preview-mirror.mjs 异步预热，cos-attachments.mjs 复用 FEAT-006 私有桶临时目录。历史上传恢复时跳过批量预热，查看时补齐。
- 助手检查代码评价（2026-12-19） 定向测试共 10 项通过（服务/COS 2 项、冷启动与首屏浏览器 7 项、气泡回归 1 项），含 MCP 与网页同一媒体逐字节对照。隔离 Chrome 页面、隔离签名接口、真实上海 COS，预热命中后 1086×1448 和 3072×4096 两图点击到解码后下一帧分别 251、270 ms，缩略图加大图分别 250542、613022 字节。COS 断开后本机两档均 200。原公网两条样本地址返回 404，缺同图旧版耗时。

2026-12-19 冷启动补验（IMG-20261219-COLD-01）。用户要求“任一链接就绪就更新对应 URL”。usePreviewUrls 在 15 秒窗口按 1、1.5、2 秒退避，双档就绪或卸载后停止；`/api/media/previews` 未返回前先显示本机缩略图和大图，COS 链接返回后再替换，避免首屏被慢隧道阻塞。7 项冷启动/首屏浏览器用例、2 项服务/COS 用例及 1 项气泡回归通过。隔离仿拍图连续两次 warming 后同页切换，上海 COS 两档均为 200 WebP，分别 3272、247270 字节。已受控发布：后端 release `1797658217657-a9470667` / PID 33805，前端 `feishu-mxtzaf8k`；公网 `/api/media/previews` 返回上海 COS 签名地址，1086×1448 仿拍图缩略图 5,954 B、大图 432,336 B，点击到清晰显示 361 ms。


### 2026-12-20 · 气泡样式与可见加载

12 月 19 日已发布的等比缩略图在可见加载调整时误用旧版 Git 文件作为样式基准。恢复图片文件与图片块共用图库，按钮最长边 100px，多图横排换行。普通文件保留文件名和下载。已调整 `bubble-image-thumbnails.test.mjs` 和 `cos-cold-preview.test.mjs`，按实际控件尺寸、换行和下载入口验收。加载时机独立检查进屏请求、离屏释放和发送预览交接。

### 2026-12-25 · 发送图片首帧交接
- 输入框清空时，RenderedImage 首帧沿用本地预览，服务器缩略图加载后替换。保留远端请求的可见性条件和离屏释放。通用 MCP message_list 读回原测试对话。
- 已发布 feishu-my2too25，前端作业 78f0d7d9-e2a2-408f-a888-6ec3ae56e0d3。线上延后观察回调 300ms，第一帧至确认前后图片自然宽度均为 192，记录 /tmp/negus-refine.6If5Ox/image-final.log。员工对话三种宽度回底按压中心保持 160、195、888。

### MOBILE-20261227-01 · 输入框图文挂起

- 用户评价及原话（2026-12-27）“核查图片准备、上传、确认全过程，超时可恢复原图文和引用并原地重试，已受理不重发。”
- 助手评价（2026-12-27）imageUpload 在取消时释放串行转码队列，useAttachmentDraft 从提交起为准备和上传共设 60 秒上限。沿用 ConversationComposer 恢复文字、图片、引用。提交后沿用 20 秒确认，executionApi 单次回执查询限 8 秒，待确认沿用原编号，已受理不再提交。
- 隔离 Chrome 390×844 缩短计时，先挂起解码，再挂起上传，均恢复原草稿和引用，第三次放行且延迟回执。普通 msg-my4pgylm-65b5dac8-8d69-4e4f-91e1-1dfa38f035ff 和员工 msg-my4pgylm-78d0df8d-e5fe-46fe-be61-c046cbf03429 各一次消息提交、一次查证，保留一张附件。
