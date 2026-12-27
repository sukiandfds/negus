# `ui-feishu/shared/features/project-directory/hooks/useFilterSwipe.ts`

> 审计日期：2026-12-27 · 103 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：消息列表目录、分类手势、当前任务快照

## 作用

消息分类的点击/触摸横向切换：跟手位移、阈值判定、主题时长收尾及防误触点击。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/hooks/useMotion.ts`、`ui-feishu/shared/features/project-directory/model/workspaceTypes.ts`
- 被以下文件引用：`ui-feishu/shared/features/project-directory/components/ConversationList.tsx`
- 导出：`categories`、`useFilterSwipe`

## 行为与动效接入

- `setTimeout`：第 56 行。

## 可能冲突与精简点

- **收尾依赖定时器**：`setTimeout(complete, duration + 16)` 模仿动画，不等 transitionend；标签页节流或系统卡顿会让页面状态切换延迟，动画被打断时也会滞后。
- **点击和拖动共用 CSS transform**：`--offset`/`--indicator` 用百分比，JS 控制 `data-settling` 决定是否 transition；从拖动松手到切换会先设置目标位置再等计时，干净但有硬编码 16ms。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/project-directory/hooks/useFilterSwipe.ts`。
- 结论依据：完整读取该文件（103 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
