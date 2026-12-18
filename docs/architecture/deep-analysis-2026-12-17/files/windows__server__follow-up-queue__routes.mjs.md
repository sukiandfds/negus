# windows/server/follow-up-queue/routes.mjs

- 行数：105
- 概括：导出 createFollowUpQueueRoutes

## 依赖

- `../conversations/conversation-input.mjs`
- `../http/request-utils.mjs`
- `../media/cos-attachments.mjs`
- `../models/reasoning-efforts.mjs`
- `../ops-latency/clock.mjs`
- `node:crypto`

## 导出

- `const createFollowUpQueueRoutes` = ({ queue, media, museMessages }) => async (request, response, url) => {

## 接口路径

- `/api/session/queue`

## 存储键/事件名

- `node:crypto`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
