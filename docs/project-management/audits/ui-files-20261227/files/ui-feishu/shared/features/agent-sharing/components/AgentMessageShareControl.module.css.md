# `ui-feishu/shared/features/agent-sharing/components/AgentMessageShareControl.module.css`

> 审计日期：2026-12-27 · 56 行 · 角色：局部 CSS 模块 · 所属：员工消息被带到群聊

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：56 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 10 行 .backdrop { composes: ui-backdrop from global; }；第 11 行 .dialog { composes: ui-dialog ui-sheet from global; --sheet-width: 360px; overflow: hidden; }；第 19 行 .closeButton { composes: ui-icon from global; }
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.roomButton`：第 21, 37 行
  - `.error`：第 43, 53 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:` 使用：
  - 第 56 行：.spinning { animation: var(--spin-animation) .9s linear infinite; }
- `transition:` 使用：第 39 行 `.roomButton { transition: border-color var(--duration-fast) var(--ease-out), transform var(--duration-fast) var(--ease-spring); }`

## 可能冲突与精简点

- 存在字面时长/曲线；主题时长调整后该处不会同步变化。
- 同名规则后置覆盖较多，增加选择器优先级与维护风险；合并前要核对响应式上下文。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。
- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/agent-sharing/components/AgentMessageShareControl.module.css`。
- 结论依据：完整读取该文件（56 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
