# `ui-feishu/shared/features/intelligence-efficiency/components/IntelligenceEfficiencyControl.module.css`

> 审计日期：2026-12-27 · 60 行 · 角色：局部 CSS 模块 · 所属：模型智力效率比较

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：60 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 2 行 .trigger { composes: ui-icon from global; width: 22px; height: 22px; flex: none; }；第 3 行 .closeButton { composes: ui-icon from global; }；第 4 行 .actionButton { composes: ui-icon from global; }
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.closeButton`：第 2, 50 行
  - `.actionButton`：第 3, 50 行
  - `.filterButton`：第 4, 17, 52 行
  - `.textButton`：第 4, 17, 20, 52 行
  - `.header`：第 9, 48 行
  - `.header h2`：第 10, 48 行
  - `.header p`：第 11, 49 行
  - `.controls`：第 14, 51 行
  - `.filterRow`：第 15, 23 行
  - `.cardViewport`：第 25, 53 行
  - `.modelGroup`：第 28, 54 行
  - `.cardGrid`：第 31, 55 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:` 使用：
  - 第 45 行：.spinning { animation: var(--spin-animation) .8s linear infinite; }
- `transition:` 使用：第 5 行 `.filterButton, .textButton { transition: border-color var(--duration-fast) var(--ease-out), background var(--duration-fast) var(--ease-out), color var(--duration-fast) var(--ease-out), transform var(--duration-fast) var(--ease-spring); }`

## 可能冲突与精简点

- **模型颜色不在主题**：10 个硬编码色值用于图表区分，`--model-color` 只作为数据色而非 UI 主题；暗色下对比度需单独核对。
- **内嵌滤镜/卡片 hover brightness**：`filter: brightness(1.08)` 与主题 hover 颜色策略不同，可能覆盖图片/卡片真实颜色。
- **弹窗内容密集**：在自己的模块中再定义 header/filter/card，无法与设置页/其他弹窗共享标题和按钮规范。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。
- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/intelligence-efficiency/components/IntelligenceEfficiencyControl.module.css`。
- 结论依据：完整读取该文件（60 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
