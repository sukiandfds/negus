# `ui-feishu/shared/components/DiagramViewer.tsx`

> 审计日期：2026-12-27 · 54 行 · 角色：React UI 组件 · 所属：共享 UI 组件

## 作用

「共享 UI 组件」中的React UI 组件页面/控件，主要导出 `DiagramViewer`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/components/CodeBlock.module.css`
- 被以下文件引用：`ui-feishu/shared/components/MermaidBlock.tsx`
- 导出：`DiagramViewer`

## 行为与动效接入

- `调用原生 showModal`：第 19 行。
- `通过 portal 挂到 body`：第 2, 30 行。
- `requestAnimationFrame`：第 21, 27 行。
- `事件监听`：第 22 行。

## 可能冲突与精简点

- **原生 dialog + WAAPI?**：仅 `requestAnimationFrame(fit)` 进行布局，没有入场动画声明；dialog 命中 motion.css 通用 entry，关闭直接卸载，没有 exit。
- **缩放/自适应**：TransformWrapper 的交互由第三方管理，与主题动效无关；防止加入 transform 过渡到 viewer 容器，否则会和库 transform 冲突。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/components/DiagramViewer.tsx`。
- 结论依据：完整读取该文件（54 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
