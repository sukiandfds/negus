# `ui-feishu/src/plugins.tsx`

> 审计日期：2026-12-27 · 34 行 · 角色：React UI 组件 · 所属：应用入口与主壳层

## 作用

读取构建期插件清单，按 startup/idle/demand 加载前端插件并渲染统一 LazyPage 外壳。

## 接口与依赖

- 本地导入：`ui-feishu/shared/components/LazyPage.tsx`、`ui-feishu/shared/shared/api/recordUse.ts`
- 被以下文件引用：`ui-feishu/src/AppRail.tsx`、`ui-feishu/src/FeishuApp.tsx`
- 导出：`plugins`、`pluginSection`、`PluginPage`

## 行为与动效接入

- `setTimeout`：第 19 行。
- `事件监听`：第 21 行。

## 可能冲突与精简点

- 未发现独立的关键帧或全局样式覆盖；重点复用的是构件的共同主题类，保持现状即可。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/src/plugins.tsx`。
- 结论依据：完整读取该文件（34 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
