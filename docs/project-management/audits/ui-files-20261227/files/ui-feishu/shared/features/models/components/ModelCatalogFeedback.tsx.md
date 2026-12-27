# `ui-feishu/shared/features/models/components/ModelCatalogFeedback.tsx`

> 审计日期：2026-12-27 · 38 行 · 角色：React UI 组件 · 所属：模型目录、渠道、默认模型与推理强度

## 作用

「模型目录、渠道、默认模型与推理强度」中的React UI 组件页面/控件，主要导出 `ModelCatalogFeedback`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/hooks/useOpenDialog.ts`、`ui-feishu/shared/shared/api/http.ts`、`ui-feishu/shared/features/models/data/modelCatalogRefresh.ts`、`ui-feishu/shared/features/models/components/ChannelManager.module.css`
- 被以下文件引用：`ui-feishu/shared/features/models/components/ChannelManager.tsx`、`ui-feishu/shared/features/models/components/ModelSettingsControl.tsx`
- 导出：`ModelCatalogFeedback`

## 行为与动效接入

- `原生 dialog 挂载即 showModal`：第 2, 13 行。
- `通过 portal 挂到 body`：第 3, 28 行。

## 可能冲突与精简点

- 未发现独立的关键帧或全局样式覆盖；重点复用的是构件的共同主题类，保持现状即可。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/models/components/ModelCatalogFeedback.tsx`。
- 结论依据：完整读取该文件（38 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
