# `ui-feishu/shared/features/models/components/ChannelManager.tsx`

> 审计日期：2026-12-27 · 222 行 · 角色：React UI 组件 · 所属：模型目录、渠道、默认模型与推理强度

## 作用

模型渠道管理弹窗：渠道列表、默认/复制/测试/删除、编辑表单、刷新与目录删除反馈。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/api/http.ts`、`ui-feishu/shared/features/models/hooks/useChannelCatalog.ts`、`ui-feishu/shared/features/models/components/ChannelManager.module.css`、`ui-feishu/shared/features/models/model/modelDefaults.ts`、`ui-feishu/shared/features/models/model/reasoningEffortLabels.ts`、`ui-feishu/shared/features/models/components/ModelCatalogFeedback.tsx`、`ui-feishu/shared/features/models/data/modelCatalogRefresh.ts`、`ui-feishu/shared/features/models/model/types.ts`
- 被以下文件引用：`ui-feishu/shared/features/models/components/ModelSettingsControl.tsx`、`ui-feishu/shared/features/settings/SettingsPage.tsx`
- 导出：`ChannelManager`

## 行为与动效接入

- `调用原生 showModal`：第 64 行。
- `通过 portal 挂到 body`：第 2, 159 行。
- `事件监听`：第 25, 26, 27, 28, 66 行。

## 可能冲突与精简点

- **弹窗无统一外壳**：直接 `<dialog>` 手写宽度、圆角、阴影、表单和按钮；未组合 ui-modal/ui-fields，关闭即卸载，无退出动画。
- **内部 operation menu 手写**：`actionMenu` 固定定位并手写 z-index/max-height，与共享 DropdownMenu 行为（焦点/外部点击/Escape/退出）分开；易与父弹窗的滚动/打开状态冲突。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/models/components/ChannelManager.tsx`。
- 结论依据：完整读取该文件（222 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
