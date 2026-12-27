# `ui-feishu/shared/features/employee-capabilities/components/EmployeeCapabilityPanel.module.css`

> 审计日期：2026-12-27 · 28 行 · 角色：局部 CSS 模块 · 所属：员工运行时能力与身份

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：28 行；CSS 模块：是。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.panel`：第 1, 27 行
  - `.spinner`：第 20, 22 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:` 使用：
  - 第 23 行：.spinner { animation: var(--spin-animation) .9s linear infinite; }

## 可能冲突与精简点

- 存在字面时长/曲线；主题时长调整后该处不会同步变化。
- 同名规则后置覆盖较多，增加选择器优先级与维护风险；合并前要核对响应式上下文。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/employee-capabilities/components/EmployeeCapabilityPanel.module.css`。
- 结论依据：完整读取该文件（28 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
