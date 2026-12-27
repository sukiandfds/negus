# `ui-feishu/src/style.css`

> 审计日期：2026-12-27 · 302 行 · 角色：全局/功能 CSS · 所属：应用入口与主壳层

## 作用

主界面总样式：应用三栏/移动布局、头像、消息列表、聊天区、详情面板，以及大量后置的分辨率覆盖规则。

## 选择器与结构

- 规则所在文件大小：302 行；CSS 模块：否。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.feishu-app`：第 6, 174, 181, 229 行
  - `.message-list`：第 43, 185, 232, 264 行
  - `.list-heading`：第 44, 186 行
  - `.list-heading h2`：第 45, 185, 187 行
  - `.icon-button`：第 47, 198 行
  - `.list-search`：第 50, 187 行
  - `.list-filters`：第 53, 188 行
  - `.list-filters button`：第 54, 189 行
  - `.contacts-scroll`：第 66, 189 行
  - `.contact-row.current::before`：第 68, 179 行
  - `.contact-row.current .contact-top strong`：第 69, 180 行
  - `.contact-row.current`：第 71, 179, 271 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：`avatar-pulse`（第 38 行）、`rail-in`（第 167 行）、`chat-pulse`（第 302 行）
- `animation:` 使用：
  - 第 37 行：.avatar i.pulsing { animation:avatar-pulse 1.6s ease-in-out infinite; }
  - 第 183 行：.rail-backdrop { display:block; position:fixed; inset:0; z-index:40; background:#0007; touch-action:none; animation:ui-fade var(--duration-medium) var(--ease-out); }
  - 第 264 行：.chat-surface>.chat-workspace,.message-list { animation:none; }
  - 第 300 行：.chat-running::after { animation:chat-pulse 1.8s ease-in-out infinite alternate; }
- `transition:` 使用：第 62 行 `transition:var(--control-transition), transform var(--duration-press) var(--ease-out);`；第 68 行 `.contact-row { position:relative; border-radius:var(--radius-button); margin-bottom:3px; transition:background var(--duration-fast) var(--ease-out); }`；第 73 行 `.contact-main { display:flex; align-items:center; gap:10px; width:100%; border:0; background:transparent; padding:13px 10px; text-align:left; border-radius:var(--radius-button); transition:transform var(--duration-press) var(--ease-out); }`；第 106 行 `transition:color var(--duration-fast) var(--ease-out), border-color var(--duration-medium) var(--ease-out), transform var(--duration-fast) var(--ease-out);`；第 149 行 `transition:background var(--duration-fast) var(--ease-out), transform var(--duration-fast) var(--ease-out);`；第 208 行 `.chat-title { flex:1; }.contact-more { opacity:0; transition:opacity var(--duration-fast) var(--ease-out); }.contact-row:hover .contact-more,.contact-row:focus-within .contact-more { opacity:1; }`；第 257 行 `.message-list[data-settling] :is(.filter-track>span,.contacts-scroll) { transition:transform var(--duration-overlay) var(--ease-spring); }`；第 285 行 `.conversation-tabs button { position:relative; padding:0 8px; height:21px; border:0; border-radius:var(--radius-tag); background:none; color:var(--color-text-secondary); font-size:12px; line-height:21px; white-space:nowrap; transition:background var(--duration-fast) var(--ease-out),color var(--duration-fast) var(--ease-out),box-shadow var(--duration-fast) var(--ease-out); }`
- 硬编码色值/阴影（非主题 token）：第 18 行 `background-image:linear-gradient(150deg, #ffffff12, transparent 70%);`；第 19 行 `box-shadow:inset 0 0 0 1px #ffffff10;`；第 39 行 `50% { box-shadow:0 0 0 4px rgba(64,195,155,.22); }`；第 175 行 `.detail-panel { position:absolute; z-index:10; right:6px; top:105px; bottom:6px; box-shadow:-12px 0 24px #0004; }`；第 183 行 `.rail-backdrop { display:block; position:fixed; inset:0; z-index:40; background:#0007; touch-action:none; animation:ui-fade var(--duration-medium) var(--ease-out); }`；第 277 行 `.chat-full-name { margin:auto; padding:18px; max-width:min(460px,85vw); max-height:65dvh; overflow:auto; overflow-wrap:anywhere; background:var(--color-surface-raised); color:var(--color-text); border:1px solid var(--color-border); border-radius:var(--radius-dialog); box-shadow:0 8px 32px #0002; }`；第 278 行 `.chat-full-name::backdrop { background:#0003; }`；第 287 行 `.conversation-tabs button[aria-pressed=true] { color:var(--color-accent); background:var(--color-surface-active); box-shadow:inset 0 1px 3px #0002; }`
- `::backdrop`：第 278 行
- 本文件包含减少动态效果分支；仍需核对全局兜底是否与限定条件冲突。

## 可能冲突与精简点

- **规则后置覆盖较多**：文件后半段再次定义 `.feishu-app`、`.message-list`、`.chat-surface`、`.chat-title-row`、`.chat-tabs`、`.list-filters` 等；原规则与媒体查询交错，单次删改容易破坏旧断点。
- **点击缩放双重叠加**：`.list-filters button:active`、`.chat-tabs button:active`、`.contact-main:active` 使用 `transform: scale`，motion.css 对前两者还写独立 `scale`，出现双倍缩放与过渡通道不一致。
- **页面入场重复**：`.chat-surface>.chat-workspace,.message-list { animation:none }` 只关闭部分全局淡入；`chat-messages` 另有 WAAPI 淡入，群聊未走同样覆盖，单聊/群聊入场不一致。
- **硬编码颜色与阴影**：头像高光、运行脉冲、遮罩、浮层阴影、选中态内阴影等继续写十六进制/rgba；主题切换只能部分跟随。
- **断点和方向判断重复**：移动端条件 `(max-width:760px), (max-width:1100px) and (orientation:portrait)` 在多段重复，容易漏改一处。
- **文件名与职责**：集中于主壳层和多个通用控件，是当前局部规则互相覆盖的主要来源之一。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/src/style.css`。
- 结论依据：完整读取该文件（302 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
