# windows/server/execution/execution-tracker.mjs

- 行数：476
- 概括：导出 createExecutionTracker

## 依赖

- `../conversations/content-blocks.mjs`
- `../conversations/conversation-input.mjs`
- `../conversations/message-identity.mjs`
- `../media/content-media.mjs`
- `./activity.mjs`
- `./protocol.mjs`
- `./state.mjs`

## 导出

- `const createExecutionTracker` = ({ broadcast, stateFile = "", onTurnTerminal = () => {}, registerMedia = () => null, obs

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
