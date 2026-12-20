# windows/server/status-panel/task-check.mjs

- 行数：19
- 概括：This deadline tracks the promise to the parent chat, independently of whether the panel is open.

## 文件说明

This deadline tracks the promise to the parent chat, independently of whether the panel is open.

## 导出

- `const checkWindow` = 5 * 60 * 1000;
- `function backgroundChecks` ({read,save,probe,notify,onError=console.error,now=Date.now,delay=setTimeout,cancel=clearT

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
