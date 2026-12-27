# `ui-feishu/shared/styles/tokens.css`

> 审计日期：2026-12-27 · 102 行 · 角色：全局/功能 CSS · 所属：主题与共享样式

## 作用

全站设计令牌：颜色（light-dark）、字体、字号、圆角、尺寸、层级辅助、阴影、材质模糊和动效时长/曲线。


## 直接依赖与使用方

- 导入：无
- 被导入：0 个文件；核心入口为 `ui-feishu/src/style.css`。

## 选择器与结构

- 规则所在文件大小：102 行；CSS 模块：否。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `:root`：第 1, 97 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:` 使用：
  - 第 78 行：--spin-animation: ui-spin;
  - 第 79 行：--fade-animation: ui-fade;
- `transition:` 使用：第 75 行 `--control-transition: background-color var(--duration-fast) var(--ease-out), color var(--duration-fast) var(--ease-out);`
- 硬编码色值/阴影（非主题 token）：第 3 行 `--color-bg: light-dark(#f5f7fb, #161719);`；第 4 行 `--color-sidebar: light-dark(#ffffff, #1d1e21);`；第 5 行 `--color-surface: light-dark(#ffffff, #27292d);`；第 7 行 `--color-surface-hover: light-dark(#132b5410, #ffffff0b);`；第 8 行 `--color-surface-active: light-dark(#e2ecff, #303b4c);`；第 9 行 `--color-user-message: light-dark(#dbeaff, #283952);`；第 10 行 `--color-composer: light-dark(#ffffff, #202226);`；第 11 行 `--color-border: light-dark(#1834671c, #ffffff0d);`；第 12 行 `--color-border-strong: light-dark(#18346735, #ffffff20);`；第 13 行 `--color-text: light-dark(#192539, #edeef1);` 等，共 45 行。

## 可能冲突与精简点

- 存在硬编码颜色/阴影，主题切换和 future palette 调整需要逐个改。
- 同名规则后置覆盖较多，增加选择器优先级与维护风险；合并前要核对响应式上下文。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/styles/tokens.css`。
- 结论依据：完整读取该文件（102 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
