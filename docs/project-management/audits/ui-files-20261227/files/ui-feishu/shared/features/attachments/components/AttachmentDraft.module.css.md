# `ui-feishu/shared/features/attachments/components/AttachmentDraft.module.css`

> 审计日期：2026-12-27 · 28 行 · 角色：局部 CSS 模块 · 所属：输入框附件选择、上传、预览与发送

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：28 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 1 行 .hiddenInput { composes: ui-hidden from global; }；第 2 行 .attachButton { composes: ui-tool from global; }
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.fileIcon`：第 6, 7 行
  - `.meta strong`：第 10, 11 行
  - `.meta small`：第 10, 12 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- `transition:` 使用：第 14 行 `.item button { position: absolute; top: 1px; right: 1px; display: grid; width: 24px; height: 24px; place-items: center; border: 0; border-radius: var(--radius-button); background: transparent; color: var(--color-text-secondary); cursor: pointer; transition: var(--control-transition); }`
- 硬编码色值/阴影（非主题 token）：第 8 行 `.fileIcon { display: grid; place-items: center; background: rgba(255,255,255,.06); color: var(--color-text-muted); }`；第 15 行 `.item button:hover { background: rgba(0,0,0,.78); color: #fff; }`

## 可能冲突与精简点

- **主题硬编码**：`.fileIcon` 用 `rgba(255,255,255,.06)`；移除按钮 hover `rgba(0,0,0,.78)` + `#fff`，浅/深主题不一致且不随主题变化。
- **重复隐藏类**：组件里 `.srOnly` 手写 clip/position，项目已有 `ui-hidden`；可复用统一类。
- **上传状态样式**：附件删除按钮信用 `var(--control-transition)`，但与全局 `ui-tool` 的按压 scale 不作用于此按钮，保留即可。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。
- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/attachments/components/AttachmentDraft.module.css`。
- 结论依据：完整读取该文件（28 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
