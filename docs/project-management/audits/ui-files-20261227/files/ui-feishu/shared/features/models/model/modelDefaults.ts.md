# `ui-feishu/shared/features/models/model/modelDefaults.ts`

> 审计日期：2026-12-27 · 122 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：模型目录、渠道、默认模型与推理强度

## 作用

「模型目录、渠道、默认模型与推理强度」中的TypeScript 数据/逻辑/样式绑定模块，导出 `ModelDefaults, readModelDefaults, refreshModelDefaults, acceptSavedDefaults, writeModelDefaults, useModelDefaults, providerIdOf, providerIdForModel, channelProviderId, chooseEffort, resolveVisibleModel`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/api/http.ts`、`ui-feishu/shared/shared/state/localCache.ts`、`ui-feishu/shared/features/models/model/types.ts`
- 被以下文件引用：`ui-feishu/shared/features/conversations/hooks/useConversationCatalog.ts`、`ui-feishu/shared/features/conversations/hooks/useConversationDrafts.ts`、`ui-feishu/shared/features/conversations/hooks/useConversationModel.ts`、`ui-feishu/shared/features/models/components/ChannelManager.tsx`、`ui-feishu/shared/features/models/components/ModelSettingsControl.tsx`、`ui-feishu/shared/features/models/hooks/useChannelCatalog.ts`、`ui-feishu/src/FeishuApp.tsx`
- 导出：`ModelDefaults`、`readModelDefaults`、`refreshModelDefaults`、`acceptSavedDefaults`、`writeModelDefaults`、`useModelDefaults`、`providerIdOf`、`providerIdForModel`、`channelProviderId`、`chooseEffort`、`resolveVisibleModel`

## 行为与动效接入

- `setInterval`：第 69 行。
- `事件监听`：第 68 行。

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/models/model/modelDefaults.ts`。
- 结论依据：完整读取该文件（122 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
