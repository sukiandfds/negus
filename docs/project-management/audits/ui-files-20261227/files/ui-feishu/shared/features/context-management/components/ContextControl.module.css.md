# `ui-feishu/shared/features/context-management/components/ContextControl.module.css`

> 审计日期：2026-12-27 · 54 行 · 角色：局部 CSS 模块 · 所属：上下文用量、压缩与自动压缩阈值

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：54 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 3 行 .trigger { composes: ui-trigger from global; width: 210px; max-width: 46vw; }；第 7 行 composes: ui-menu from global;
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.trigger`：第 1, 52 行
  - `.menu`：第 4, 52 行
  - `.compactButton`：第 25, 42 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:` 使用：
  - 第 49 行：.compacting svg { animation: var(--spin-animation) .9s linear infinite; }
- `transition:` 使用：第 44 行 `.compactButton { transition: background var(--duration-fast) var(--ease-out), color var(--duration-fast) var(--ease-out), transform var(--duration-fast) var(--ease-spring); }`
- 硬编码色值/阴影（非主题 token）：第 21 行 `.meter { height: 3px; overflow: hidden; border-radius: 2px; background: rgba(255, 255, 255, .08); }`

## 可能冲突与精简点

- **硬编码 meter 底色**：`rgba(255,255,255,.08)` 在浅色主题中几乎不可见；应使用浅/深 token。
- **菜单/触发器的交互**：menu 用 ui-menu 动画（ui-menu-in），compact button 使用 transform active；与其他 icon button 的 scale 策略不同，但作用元素不同，不会直接叠加。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。
- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/context-management/components/ContextControl.module.css`。
- 结论依据：完整读取该文件（54 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
