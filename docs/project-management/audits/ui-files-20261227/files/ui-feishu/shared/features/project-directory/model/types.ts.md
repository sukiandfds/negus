# `ui-feishu/shared/features/project-directory/model/types.ts`

> 审计日期：2026-12-27 · 61 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：消息列表目录、分类手势、当前任务快照

## 作用

「消息列表目录、分类手势、当前任务快照」中的TypeScript 数据/逻辑/样式绑定模块，导出 `ProjectKind, ProjectRuntimeStatus, DirectoryProject, DirectoryConversation, ProjectDirectoryResponse, DisplayStatus`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/conversations/model/types.ts`、`ui-feishu/shared/features/execution/model/types.ts`
- 被以下文件引用：`ui-feishu/shared/features/conversations/data/conversationSnapshot.ts`、`ui-feishu/shared/features/project-directory/components/ProjectStatusBadge.tsx`、`ui-feishu/shared/features/project-directory/data/projectDirectoryApi.ts`、`ui-feishu/shared/features/project-directory/hooks/useProjectDirectory.ts`、`ui-feishu/shared/features/project-directory/model/conversationDirectory.ts`、`ui-feishu/shared/features/project-directory/model/presentation.ts`、`ui-feishu/shared/features/settings/SettingsPage.tsx`
- 导出：`ProjectKind`、`ProjectRuntimeStatus`、`DirectoryProject`、`DirectoryConversation`、`ProjectDirectoryResponse`、`DisplayStatus`

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现其他 UI 文件引用以下符号，可收窄 export（保留函数本身，当前行为不变）：`ProjectKind`.

## 证据

- 文件：`ui-feishu/shared/features/project-directory/model/types.ts`。
- 结论依据：完整读取该文件（61 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
