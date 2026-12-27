# `ui-feishu/shared/features/project-management/model/types.ts`

> 审计日期：2026-12-27 · 74 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：项目管理页面、草稿和项目记忆

## 作用

「项目管理页面、草稿和项目记忆」中的TypeScript 数据/逻辑/样式绑定模块，导出 `ProjectManagementEntryDetail, ProjectPageDraftComponent, ProjectPageDraft, ProjectManagementCategory, ProjectManagementProject, ProjectManagementDocument`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/project-entries/types.ts`、`ui-feishu/shared/features/project-entries/types.ts`
- 被以下文件引用：`ui-feishu/shared/features/project-management/ProjectManagementApp.tsx`、`ui-feishu/shared/features/project-management/components/ProjectMemoryPanel.tsx`、`ui-feishu/shared/features/project-management/data/projectManagementApi.ts`
- 导出：`ProjectManagementEntryDetail`、`ProjectPageDraftComponent`、`ProjectPageDraft`、`ProjectManagementCategory`、`ProjectManagementProject`、`ProjectManagementDocument`

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现其他 UI 文件引用以下符号，可收窄 export（保留函数本身，当前行为不变）：`ProjectPageDraftComponent`、`ProjectManagementCategory`、`ProjectManagementProject`.

## 证据

- 文件：`ui-feishu/shared/features/project-management/model/types.ts`。
- 结论依据：完整读取该文件（74 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
