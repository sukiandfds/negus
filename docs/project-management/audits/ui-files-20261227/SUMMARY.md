# UI 逐文件审计汇总（2026-12-27）

## 范围与方法

审计快照：2026-12-27 01:40（Asia/Shanghai），按当时工作树中的 UI 源码生成。

本次对 `ui-feishu/src`、`ui-feishu/shared` 的 268 个源码文件，以及 `ui-feishu` 根入口/配置和 `public` 清单、Service Worker 完整读取，共生成 **275 份逐文件报告**，索引见 [INDEX.md](INDEX.md)。

- 47 个 CSS：38 个 CSS Module、9 个全局/共享样式文件。
- 20 个 `@keyframes`，分布在 10 个 CSS 文件；共有 45 条 `animation:`、41 条 `transition:` 声明。
- 26 个 CSS 文件含 96 行硬编码颜色/阴影值。
- 12 个 React 组件使用 `usePresence` 保留退出节点；2 个页面区域调用 `usePageMotion`；4 个脚本文件直接调用 WAAPI（`useMotion`、`useEdgeBounce`、`MessageInput`、`FeishuApp`）。
- 当前工作树中未找到 `role="tab"`、`role="tabpanel"` 的实际节点；`motion.css` 中对应选择器目前空转。

排除项：`node_modules`、`dist`、`runtime` 抓取与日志、`validation` 历史截图/结果、二进制图标图片、锁文件和 tsbuildinfo。它们是依赖、生成物或验证记录，不属于当前维护源码。

## 总体结论

项目已经具备 `tokens.css + motion.css + controls.css + global.css` 这一层主题基础，但“统一主题管理”还没有闭环。当前最容易造成跳变和样式打架的不是缺少 token，而是 **同一交互被多层机制同时控制**：

1. 共用 `motion.css` 用独立 `scale` 做按压，多个本地规则仍用 `transform: scale()`；
2. 弹窗/抽屉进入时由组件或共享类指定一种变换，退出时由 `usePresence` 统一切成另一种变换；
3. 页面、内容区、消息区同时存在 CSS 淡入、WAAPI 淡入和嵌套父容器淡入；
4. 群聊复用了单聊消息组件，却漏掉单聊的动效覆盖；
5. 弹窗、菜单、抽屉有三套以上入场动画，没有统一生命周期。

精简时不应继续在单个 CSS Module 里补局部覆盖。建议先把“基础控件按压、浮层进入/退出、页面切换、消息入场”四类动效分别收口到共享机制，再删局部规则。

## 高优先级风险

### P0-1：同一按钮同时 `transform` 和 `scale`，缩放会叠加或跳变

- `motion.css:7-12` 对 `nav button, [role="tab"], .list-filters button, .ui-tool` 使用独立 `scale` 和 `scale` transition。
- `controls.css:41-48` 对 `.ui-tool`、`.icon-button` 使用 `transform: scale(...)`；`style.css:62-65`、`style.css:106-108` 对分类按钮和聊天页签也使用 `transform: scale(...)`。
- `transform` 与独立 `scale` 会分别生效，视觉缩放是两者相乘；同时本地 unlayered 规则的 `transition` 会覆盖共享层的 `scale` 过渡，导致一部分缩放平滑、另一部分直接跳。
- 当前受影响入口包括输入框工具按钮（`.ui-tool`）、消息分类按钮（`.list-filters button`）、聊天页签（`nav .chat-tabs button`）、状态面板导航里的 `.icon-button`。

**建议：** 主题层只保留一种按压缩放通道（推荐独立 `scale`），删除组件里的同义 `transform: scale()`，并把 `scale` 明确加入共享 transition。所有 hover/active 规则通过主题类复用。

### P0-2：进入用 `transform`、退出用 `translate`，快速关闭会位置跳变

- `motion.css:40-47` 的 `[data-exiting]` 统一播 `surface-out`，只变化 `translate`。
- 组件入场却有不同通道：`controls.css:123` 的 `.ui-dialog/.ui-modal[open]` 用 `ui-dialog-in`（改变 `transform`）；`rail.css:124` 的移动抽屉用 `rail-in`（改变 `transform`）；`GoalControl.module.css:16-17` 的目标编辑器用 `editor-in`（改变 `transform`）。
- `ShareConversationDialog` 和 `ForwardMessageDialog` 用 `usePresence` 做退出，但它们的对话框同时命中 `.ui-dialog`/`.ui-modal[open]`；打开动画还没结束时快速关闭，`transform` 被卸下，随后只动画 `translate`，会出现折返/跳动。移动端导航抽屉同理。

**建议：** 为共享的 `enter/exit` 生命周期定义同一套几何属性。所有浮层只由 `data-motion="dialog|sheet|drawer|menu"` 和主题变量控制，`usePresence` 不再硬编码到 `surface-out` 的另一种几何属性。

### P0-3：多层淡入同时驱动同一页面

- 打开设置：`motion.css:16-19` 让 `.settings-overlay` 淡入；`SettingsPage.module.css:1` 的 `.page` 再淡入；`SettingsPage.tsx:69,82` 通过 `usePageMotion` 对 `.contentInner` 做 WAAPI 透明度动画。
- 打开单聊：`motion.css:16-19` 让 `.chat-workspace` 淡入；`ChatWorkspace.tsx:74` 的 `usePageMotion` 又对 `.chat-messages` 做 WAAPI 淡入。
- 移动端进入聊天：`FeishuApp.tsx:109-119` 用 WAAPI 做 `translate` 滑入，同时 `.chat-workspace` 仍会命中 CSS `ui-fade`。
- `usePageMotion` 在 identity 连续变化时先 `cancel()` 旧动画再从 `opacity: 0.62` 重建（`useMotion.ts:14-22`）；快速切分类/切线程会重复出现轻微闪暗，并且每组持续时间不同。

**建议：** 每层导航只允许一个进入动效所有者。页面切换由 App 层统一调度；页面内部只做内容替换，不再叠加 `.page` 淡入或子区 WAAPI 淡入。

### P0-4：群聊消息仍执行整行入场，单聊已禁用，行为不一致

- `ConversationView.module.css:6-7` 默认给 `.message` 加 `message-in`。
- 只有 `.chat-surface` 下的消息在 `ConversationView.module.css:62-65` 被设为 `animation: none`。
- 群聊 `GroupWorkspace` 不位于 `.chat-surface` 内，`MessageTimeline` 复用的 `Message` 行因此仍播放整行淡入。补载历史或状态刷新造成节点重挂载时，整批消息会重新入场，单聊则不会。

**建议：** 将消息入场策略放到共享的 Message 行根类，按“新到达消息”而不是“节点首次出现”触发；历史补载不播放入场。

### P0-5：减少动态效果存在 JS 绕过

- `ProjectStatusControl.tsx:187` 直接调用 `scrollIntoView({ behavior: "smooth" })`。全局 `prefers-reduced-motion` 只能覆盖 CSS 的 `scroll-behavior`，覆盖不了 JS 的 `behavior: "smooth"`。
- `useEdgeBounce.ts:21-25` 用 220ms + `ease-out` 的 WAAPI，虽然检查了 reduce，但未读取主题 `--duration-*` / `--ease-*`。
- `useFilterSwipe.ts:55-56` 用 `duration + 16ms` 的 `setTimeout` 代替动画结束事件，后台标签页节流或掉帧时收尾会晚于视觉。

**建议：** `scrollIntoView` 先判断 `matchMedia('(prefers-reduced-motion: reduce)')`；边缘回弹改用主题令牌；手势收尾监听 `transitionend`/`animationend`，只保留一个最大超时兜底。

## 中优先级风险

### 1. 弹窗、菜单和抽屉有多套互不一致的生命周期

现有入场至少包括：

| 机制 | 证据 | 结果 |
| --- | --- | --- |
| `ui-dialog-in` | `controls.css:123` | 大部分共享 dialog 使用 transform + opacity，250ms spring |
| `ui-menu-in` | `controls.css:88-91` | 菜单使用 200ms + `--menu-offset` |
| `surface-in` | `motion.css:20-24,36-39` | 普通 `role=dialog`、`.detail-panel` 使用 translate + opacity |
| `enter` | `CurrentTasksWidget.module.css:23,37` | 任务弹窗自建 150ms 位移，优先级高于通用 dialog |
| `editor-in` | `GoalControl.module.css:16-17` | 目标抽屉自建 250ms transform 位移 |
| `rail-in` | `rail.css:124` / `style.css:167-170` | 移动导航抽屉自建 transform 位移 |
| `notice-in` | `AppUpdateNotice.module.css:6,32-35` | 更新提示自建 transform + scale |
| `option-check` | `UserInputDialog.module.css:63-64` | 单选项自建 bounce |
| `jump-in` / `message-in` / `send-in` | `ConversationView.module.css:2-7,64-68` | 消息区域自建位移/缩放 |

同时，`useOpenDialog`、`showModal` 的调用点中有多处在关闭时直接条件卸载，没有退出阶段：`ModelInfoDialog`、`ChannelManager`、`AgentMessageShareControl`、`ProjectStatusControl` 面板、`CreateGroupDialog`、`WorkspacePanel` 讨论弹窗、`EditableDesktop` 菜单等。用户会看到“有的弹窗滑出、有的瞬间消失”。

**建议：** 抽出唯一的 `Surface` 基础组件或共享 class 约定，统一管理 `open/exit/backdrop/focus`；`CurrentTasksWidget`、`GoalControl`、`rail`、`AppUpdateNotice` 只保留尺寸/位置变体，不再各自定义关键帧。

### 2. 对话框/浮层视觉壳重复，且遮罩色不统一

- 主动画之外，当前至少有 `ui-backdrop` 56%、`ModelInfoDialog` 45%、`ShareConversationDialog` 共享 56%、`ConversationActions` 50% + 3px blur、`ChannelManager` 60%、`GoalConfirmation` 45%、`UserInputDialog` 60%、凭证弹窗 68%、`AutomationsWidget`/`CurrentTasksWidget` `#0008`、`CodeBlock` 88% 等不同遮罩。
- `ConversationActions.module.css` 同时承载对话菜单、转发、重命名、复制、建群、工作台弹窗；`DropdownMenu`、`ForwardMessageDialog`、`CreateGroupDialog`、`WorkspacePanel` 都直接依赖它，单一入口调整会影响广泛。
- `SettingsPage.module.css` 用 `.page button`、`.page input:not(.search input)` 等宽后代选择器；设置页内嵌的工作台、项目进度、图片配置、原生 Codex 子模块都会命中这些规则，子模块自己的同类选择器需要靠加载顺序才能稳定覆盖。

**建议：** 按层级定义少数共享表面：`modal`、`sheet`、`drawer`、`popover`、`menu`、`inline-card`；组件只声明宽度/内容排版。避免在页面层使用无归属的宽后代选择器覆盖子模块。

### 3. 主题色没有真正覆盖所有视觉面

硬编码主要集中在这几类：

- 状态阴影/描边：`ProjectPage.module.css:65,95-98,145-150` 仍用 `rgba(229,111,45)`、`rgba(105,207,141)` 等；`ProjectStatusBadge.module.css:2-3` 也用固定 rgba 光晕。
- 浮层阴影/遮罩：`JumpToLatest.module.css:6,12`、`AppUpdateNotice.module.css:12`、`SlashCommandMenu.module.css:15`、`EditableDesktop.module.css:42-43`、`panel.css:2`、`rail.css:123`。
- 主题色被业务 TSX 写死：`GroupWorkspace.tsx:54,196` 的群头像 `#7465a6`，`StatusPanel.tsx:94` 的连接图标 `#55b947`。
- 特殊状态背景：`AttachmentDraft.module.css:8,15` 的白色/黑色覆盖、`ContextControl.module.css:21` 的白底 meter。
- PWA 启动画面：`public/manifest.webmanifest:9-10` 固定 `#000000`，浅色主题启动仍为黑底。

图片查看器的 `#07080a`、二维码白底 `#fff`、视频黑底 `#000` 属于媒体阅读面，可以保留为深色媒体主题，但建议在 tokens 中显式命名，避免和页面主题色混在一起。

### 4. 动效时长和 easing 局部漂移

除主题变量外，仍有字面时长：

- `ProjectStatusControl.module.css:130` `140ms ease`
- `CurrentTasksWidget.module.css:23` `150ms ease-out`
- `EditableDesktop.module.css:28` `160ms ease`
- `ExecutionTimeline.module.css:15` `180ms`
- `style.css:37,300` 1.6s/1.8s 状态呼吸
- `ConversationView.module.css:64-65` 200ms 自定义 cubic-bezier
- `SlashCommandMenu.module.css:49` `.14s ease`
- `FollowUpQueue.module.css:2` `.2s ease`
- `useEdgeBounce.ts:25` 220ms `ease-out`
- `usePageMotion` 之外，`FeishuApp.tsx:116` 只读主题 duration/easing，但位移 `100%/-24%` 仍是字面量

建议把“状态动画（spin/pulse/typing）”和“导航切换动画”分开命名 token。spin 的 `.8/.9/1.15s` 多值目前有细微不一致，如果没有用户需求区别，统一成一个 `--duration-spinner`。

### 5. 动效作用在布局属性，可能增加卡顿和抖动

- `EditableDesktop.module.css:28` 对 `left/top/width/height` 做 transition。
- `ExecutionTimeline.module.css:11-12` 对 `grid-template-rows` 做 transition，同时在展开内容内部对 `.activity` 做 `reveal` 动画；如果外层的 `details` 再命中 `motion.css:26-34` 的 `details::details-content`，同一展开会叠两套高度机制。
- `ConversationView.module.css:2-3` 的 `.jumpToLatest` 用 `translate` 定位、`jump-in` 用 `transform`，按压又用 `transform`；三者作用于同一元素的组合变换，过程中容易抢同一视觉属性。

**建议：** 移动/缩放优先用 `translate`、`scale` 与固定布局；展开内容统一由一种机制（details-content 或共享 grid 展开）负责，不要同时启两层。

## 可直接处理或无行为的删减项

### 确认零行为影响

1. `shared/components/JumpToLatest/useReturnToBottom.ts:3` 的 `AUTO_FOLLOW_DISTANCE` 从未使用。`tsc --noUnusedLocals --noUnusedParameters` 已确认。
2. `shared/features/goals/hooks/useThreadGoal.ts:5` 导入的 `EditableGoalStatus` 未使用，同一检查已确认。
3. `motion.css:3-13` 的 `[role="tab"]`、`motion.css:16-17` 的 `[role="tabpanel"]`、`motion.css:16` 的 `.feishu-app > main` 当前没有对应 DOM；删除前只需确认插件不会在自身页面生成这些节点。
4. `EditableDesktop.module.css:3-4` 的 `.moreButton` 两条规则紧邻且属性被后一条覆盖，可合并为一条；合并合同一会改变当前结果。
5. 部分组件内部使用、从未被其他文件导入的导出可收窄为文件内声明，报告已在各文件“可删减评估”标记，例如 `RefreshNotice`、`MarkdownContent`、`defaultGroupComposerCopy`、`groupSessionMessage`、`conversationIdentity`。

### 需要产品判断后再删

- `MessageTimeline.tsx:174,237-242,282` 的 `highlightedId` 只写入 `data-focused`，但仓库 CSS 中没有 `[data-focused]` 选择器，定位消息后的高亮实际不可见。若确认“定位后必须高亮”，应补主题级规则；若不需要，可删状态和定时器。
- `SettingsPage.module.css:1` 的 `.page` 淡入、`motion.css` 的父层淡入、`usePageMotion` 三者都可以实现“进入设置”；保留哪一层会影响观感，应产品拍板后删另外两层，不能直接当无用样式删。
- `CurrentTasksWidget.module.css` 的后半段桌面紧凑规则和前半段同名规则有大量覆盖。可以直接删的部位极少，因为后段只覆盖了部分属性；应按最终计算值合并，不建议逐段盲删。

## 建议的精简顺序

1. **统一按压模型。** 只保留 `scale`，清理所有按钮的 `transform: scale()` 和重复 transition。完成后检查发送、分类、聊天页签、状态面板关闭、输入框工具按钮。
2. **统一浮层生命周期。** 先做 `dialog/menu/drawer/sheet` 四个表面类，统一遮罩、进入/退出关键帧、focus 和 reduced-motion；删掉 `CurrentTasksWidget/GoalControl/AppUpdateNotice/rail` 的局部入退规则。
3. **统一导航进入动效。** 每层只有一个动画所有者，移除 Settings 三层淡入、单聊父/子两层淡入；移动端 slide 与聊天 fade 取一种组合。
4. **统一消息入场策略。** 新消息才入场，历史补载不重播；让单聊/群聊共用同一个根类规则，删掉只对 `.chat-surface` 的补丁。
5. **把视觉值收回 tokens。** 先收口遮罩、阴影、状态光晕、群聊头像色、发送按钮，再处理媒体专用暗色；同时把 140/150/160/180/220ms 改为语义时长。
6. **最后按页面拆 `style.css` 和 `panel.css`，拆共享组件对功能 CSS Module 的依赖。** 先删死选择器/死状态，再合并同名后置覆盖，避免在冲突仍存在时只做文件搬家。

逐文件的作用、依赖、动效接入、具体行号和可删减判断见 [INDEX.md](INDEX.md)。
