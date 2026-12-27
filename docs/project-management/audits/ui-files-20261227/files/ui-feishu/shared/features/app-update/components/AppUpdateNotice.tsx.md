# `ui-feishu/shared/features/app-update/components/AppUpdateNotice.tsx`

> 审计日期：2026-12-27 · 51 行 · 角色：React UI 组件 · 所属：网页版本更新、Service Worker 更新与空闲自动刷新

## 作用

「网页版本更新、Service Worker 更新与空闲自动刷新」中的React UI 组件页面/控件，主要导出 `RefreshNotice, AppUpdateNotice`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/app-update/hooks/useAppUpdate.ts`、`ui-feishu/shared/features/app-update/components/AppUpdateNotice.module.css`
- 被以下文件引用：`ui-feishu/src/FeishuApp.tsx`
- 导出：`RefreshNotice`、`AppUpdateNotice`

## 可能冲突与精简点

- **自定义 RefreshNotice 导出**：只在同文件使用，export 可收窄；没有功能冲突。

## 可删减评估

- 未发现其他 UI 文件引用以下符号，可收窄 export（保留函数本身，当前行为不变）：`RefreshNotice`.

## 证据

- 文件：`ui-feishu/shared/features/app-update/components/AppUpdateNotice.tsx`。
- 结论依据：完整读取该文件（51 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
