# `ui-feishu/src/main.tsx`

> 审计日期：2026-12-27 · 24 行 · 角色：React UI 组件 · 所属：应用入口与主壳层

## 作用

浏览器入口：移动聊天路由预处理、可视视口变量同步、本地快照恢复后挂载 React 根。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/project-directory/data/projectDirectoryApi.ts`、`ui-feishu/src/FeishuApp.tsx`、`ui-feishu/shared/features/conversations/data/conversationSnapshot.ts`、`ui-feishu/shared/features/conversations/model/chatRoute.ts`
- 被前端源码直接 import：无（入口/配置或动态加载）

## 行为与动效接入

- `requestAnimationFrame`：第 12 行。
- `事件监听`：第 18, 19, 20 行。

## 可能冲突与精简点

- 未发现独立的关键帧或全局样式覆盖；重点复用的是构件的共同主题类，保持现状即可。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/src/main.tsx`。
- 结论依据：完整读取该文件（24 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
