# windows/server/group-chat/routes.mjs

- 行数：125
- 概括：导出 createGroupRoutes

## 依赖

- `../http/request-utils.mjs`
- `../media/cos-attachments.mjs`
- `./sharing.mjs`
- `node:crypto`

## 导出

- `const createGroupRoutes` = ({ groupRoom, roomDirectory, media, multiAgentDirectory }) => async (request, response, 

## 接口路径

- `/api/group/agent-settings`
- `/api/group/forward`
- `/api/group/interrupt`
- `/api/group/join`
- `/api/group/message`
- `/api/group/messages`
- `/api/group/presence`
- `/api/group/rooms`
- `/api/group/share`
- `/api/group/share-targets`
- `/api/group/snapshot`

## 存储键/事件名

- `node:crypto`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
