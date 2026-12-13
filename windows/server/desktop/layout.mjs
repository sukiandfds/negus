export const COLUMNS = 12;
export const ROW = 32;
export const defaultTiles = [{ id: "current-tasks", kind: "tasks", title: "当前任务", x: 0, y: 0, w: 6, h: 8 }];
export const automationTile = { id: "automations", kind: "automations", title: "自动化任务", x: 6, y: 0, w: 6, h: 8 };
export const circleImage = { src: "/icons/negus-icon-512-v2.png", alt: "Negus 圆形图片", shape: "circle" };
export function clampRect(rect) {
  const w = Math.max(2, Math.min(COLUMNS, Math.round(rect.w)));
  return { x: Math.max(0, Math.min(COLUMNS - w, Math.round(rect.x))), y: Math.max(0, Math.min(500, Math.round(rect.y))), w, h: Math.max(2, Math.min(24, Math.round(rect.h))) };
}
export const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export const nextRegionTitle = tiles => `新区域 ${tiles.filter(tile => tile.kind === "content").length + 1}`;
export function editTile(tiles, { id, remove, changes, display, image }) {
  const previous = tiles.find(tile => tile.id === id);
  if (remove) return tiles.filter(tile => tile.id !== id);
  if (previous && changes.kind && changes.kind !== previous.kind) return tiles;
  const base = previous || { id, kind: 'content', title: nextRegionTitle(tiles),
    x: 0, y: Math.max(0,...tiles.map(tile => tile.y + tile.h)), w: 6, h: 8 };
  const item = { ...base, ...changes, id };
  if (display) {
    if (item.kind !== 'content') return tiles;
    delete item.image;
    delete item.clock;
    delete item.request;
    delete item.content;
    if (display === 'clock') item.clock = { timeZone:'Asia/Shanghai' };
    if (display === 'logo') item.image = circleImage;
    if (display === 'image') item.image = { ...image, shape:item.shape || 'rectangle' };
  }
  return placeTile(tiles, item, previous);
}
export function placeTile(tiles, tile, previous = tiles.find(entry => entry.id === tile.id)) {
  if (previous?.pinned && (tile.x !== previous.x || tile.y !== previous.y || tile.w !== previous.w || tile.h !== previous.h)) return tiles;
  const nextTile = { ...tile, ...clampRect(tile) };
  if (tile.kind !== "content") nextTile.h = Math.max(8, nextTile.h);
  if (!previous && (tiles.length >= 60 || tiles.some(other => overlaps(other, nextTile)))) return tiles;
  const fixed = tiles.filter((entry) => entry.id !== tile.id && entry.pinned);
  if (fixed.some((entry) => overlaps(entry, nextTile))) return tiles;
  const placed = [nextTile, ...fixed];
  for (const other of tiles.filter((entry) => entry.id !== tile.id && !entry.pinned).sort((a, b) => a.y - b.y || a.x - b.x)) {
    let next = { ...other };
    while (placed.some((entry) => overlaps(entry, next))) next = { ...next, y: Math.max(...placed.filter((entry) => overlaps(entry, next)).map((entry) => entry.y + entry.h)) };
    placed.push(next);
  }
  return placed;
}
export const validTiles = (value) => Array.isArray(value) && value.length <= 60
  && new Set(value.map((entry) => entry?.id)).size === value.length
  && value.every((entry) => entry && typeof entry.id === "string" && typeof entry.title === "string" && ["tasks", "content", "automations"].includes(entry.kind)
    && (entry.pinned === undefined || typeof entry.pinned === "boolean")
    && (entry.shape === undefined || ["rectangle", "circle"].includes(entry.shape))
    && (entry.image === undefined || (typeof entry.image?.src === "string" && (entry.image.src === circleImage.src
      || /^\/(?:desktop-assets\/[\w.-]+|api\/media\/[\w-]+)$/u.test(entry.image.src)) && typeof entry.image.alt === "string"
      && ["circle", "rectangle"].includes(entry.image.shape)))
    && (entry.clock === undefined || (entry.clock?.timeZone === "Asia/Shanghai"))
    && [entry.x, entry.y, entry.w, entry.h].every(Number.isFinite) && entry.x >= 0 && entry.w >= 2 && entry.x + entry.w <= COLUMNS && entry.y >= 0 && entry.h >= 2 && entry.h <= 24
    && (!entry.content || (entry.content.role === "assistant" && typeof entry.content.text === "string"))
    && (!entry.preview || (entry.preview.role === "assistant" && typeof entry.preview.text === "string"))
    && (!entry.request || (typeof entry.request.threadId === "string" && typeof entry.request.text === "string" && Array.isArray(entry.request.after))));

export const tileLabel = tile =>
  `工作台「${tile.title}」 · 第 ${tile.x + 1}–${tile.x + tile.w} 列、第 ${tile.y + 1}–${tile.y + tile.h} 行`;
export const tileMessage = (tile, text) => `${text.trim()}\n\n${tileLabel(tile)}（组件编号 ${tile.id}）`;
