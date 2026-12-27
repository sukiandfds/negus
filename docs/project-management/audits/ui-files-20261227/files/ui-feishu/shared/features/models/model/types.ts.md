# `ui-feishu/shared/features/models/model/types.ts`

> 审计日期：2026-12-27 · 23 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：模型目录、渠道、默认模型与推理强度

## 作用

「模型目录、渠道、默认模型与推理强度」中的TypeScript 数据/逻辑/样式绑定模块，导出 `CodexModel, ModelUpdateResult`。

## 接口与依赖

- 本地导入：无
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ConversationComposer.tsx`、`ui-feishu/shared/features/models/components/ChannelManager.tsx`、`ui-feishu/shared/features/models/components/ModelSelect.tsx`、`ui-feishu/shared/features/models/components/ModelSettingsControl.tsx`、`ui-feishu/shared/features/models/components/ReasoningEffortSelect.tsx`、`ui-feishu/shared/features/models/data/modelApi.ts`、`ui-feishu/shared/features/models/data/modelCatalogCache.ts`、`ui-feishu/shared/features/models/hooks/useChannelCatalog.ts`、`ui-feishu/shared/features/models/model/modelDefaults.ts`、`ui-feishu/shared/features/native-codex/NativeCodexSettings.tsx`、`ui-feishu/shared/features/settings/SettingsPage.tsx`
- 导出：`CodexModel`、`ModelUpdateResult`

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/models/model/types.ts`。
- 结论依据：完整读取该文件（23 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
