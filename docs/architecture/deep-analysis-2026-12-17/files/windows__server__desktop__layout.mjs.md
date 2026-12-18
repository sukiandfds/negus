# windows/server/desktop/layout.mjs

- 行数：62
- 概括：导出 COLUMNS、ROW、defaultTiles、automationTile、circleImage、clampRect

## 导出

- `const COLUMNS` = 12;
- `const ROW` = 32;
- `const defaultTiles` = [{ id: "current-tasks", kind: "tasks", title: "当前任务", x: 0, y: 0, w: 6, h: 8 }];
- `const automationTile` = { id: "automations", kind: "automations", title: "自动化任务", x: 6, y: 0, w: 6, h: 8 };
- `const circleImage` = { src: "/icons/negus-icon-512-v2.png", alt: "Negus 圆形图片", shape: "circle" };
- `function clampRect` (rect) {
- `const overlaps` = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
- `const nextRegionTitle` = tiles => `新区域 ${tiles.filter(tile => tile.kind === "content").length + 1}`;
- `function editTile` (tiles, { id, remove, changes, display, image }) {
- `function placeTile` (tiles, tile, previous = tiles.find(entry => entry.id === tile.id)) {
- `const validTiles` = (value) => Array.isArray(value) && value.length <= 60
- `const tileLabel` = tile =>
- `const tileMessage` = (tile, text) => `${text.trim()}\n\n${tileLabel(tile)}（组件编号 ${tile.id}）`;

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
