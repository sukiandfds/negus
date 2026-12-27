# `ui-feishu/shared/features/models/components/ModelSettingsControl.tsx`

> 审计日期：2026-12-27 · 159 行 · 角色：React UI 组件 · 所属：模型目录、渠道、默认模型与推理强度

## 作用

「模型目录、渠道、默认模型与推理强度」中的React UI 组件页面/控件，主要导出 `ModelSettingsControl`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/hooks/useMotion.ts`、`ui-feishu/shared/shared/hooks/useDismissibleLayer.ts`、`ui-feishu/shared/features/intelligence-efficiency/components/IntelligenceEfficiencyControl.tsx`、`ui-feishu/shared/features/models/components/ChannelManager.tsx`、`ui-feishu/shared/features/models/hooks/useChannelCatalog.ts`、`ui-feishu/shared/features/models/model/types.ts`、`ui-feishu/shared/features/models/model/modelDefaults.ts`、`ui-feishu/shared/features/models/model/modelDisplayName.ts`、`ui-feishu/shared/features/models/model/reasoningEffortLabels.ts`、`ui-feishu/shared/features/models/components/ModelSelect.tsx`、`ui-feishu/shared/features/models/components/ReasoningEffortSelect.tsx`、`ui-feishu/shared/features/models/components/ModelCatalogFeedback.tsx` 等
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ConversationComposer.tsx`
- 导出：`ModelSettingsControl`

## 行为与动效接入

- `usePresence（进入/退出保留）`：第 1, 36 行。

## 可能冲突与精简点

- **菜单是 role=dialog 而非 ui-menu**：依赖 motion.css `[role=dialog]` 的 surface-in，无通用菜单边框/模糊（因此各菜单观感不同）；关闭依赖 usePresence。
- **嵌套弹层 Escape 规则复杂**：`allowEscape` 通过查询 `[role="dialog"] [role="dialog"]` 判断，组件层级/传 portal 时可能误判；建议统一从层级栈控制。
- **嵌套数据刷新**：每次打开调用 `refreshModelCatalog`，并在 close 前等待 busy，防止关闭中途状态丢失。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/models/components/ModelSettingsControl.tsx`。
- 结论依据：完整读取该文件（159 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
