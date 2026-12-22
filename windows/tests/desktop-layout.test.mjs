import test from "node:test";
import assert from "node:assert/strict";
import { clampRect, defaultTiles, overlaps, placeTile, validTiles } from "../server/desktop/layout.mjs";
test("moving and resizing clamp to content bounds", () => {
  assert.deepEqual(clampRect({ x: -9, y: -5, w: 40, h: 0 }), { x: 0, y: 0, w: 12, h: 2 });
  assert.deepEqual(clampRect({ x: 9, y: 2, w: 6, h: 8 }), { x: 6, y: 2, w: 6, h: 8 });
  assert.equal(placeTile(defaultTiles, { ...defaultTiles[0], h: 4 })[0].h, 8, "task card keeps room for three rows");
});

test("small drawn regions keep their size and survive persisted layout validation", () => {
  const rect = clampRect({ x: 8, y: 10, w: 1, h: 1 });
  assert.deepEqual(rect, { x: 8, y: 10, w: 2, h: 2 });
  assert.ok(validTiles([{ ...rect, id: "small", kind: "content", title: "小区域" }]));
});
test("collision pushes neighbors without changing their data or mutating old layout", () => {
  const before = [...defaultTiles, { id: "note", kind: "content", title: "笔记", x: 6, y: 0, w: 6, h: 8 }];
  const next = placeTile(before, { ...before[1], w: 12 });
  assert.equal(next.find((item) => item.id === "current-tasks").y, 8);
  assert.equal(before[0].y, 0);
  assert.ok(!overlaps(next[0], next[1]));
});
test("corrupt cached coordinates, duplicate IDs and malformed requests are rejected", () => {
  assert.ok(validTiles(defaultTiles));
  assert.ok(!validTiles([{ ...defaultTiles[0], x: 9 }]));
  assert.ok(!validTiles([...defaultTiles, ...defaultTiles]));
  assert.ok(!validTiles([{ ...defaultTiles[0], request: {} }]));
});
test("pinned tiles keep geometry even when a neighboring tile moves into them", () => {
  const pinned = { ...defaultTiles[0], pinned: true };
  const other = { id: "other", kind: "automations", title: "自动化任务", x: 6, y: 0, w: 6, h: 8 };
  assert.deepEqual(placeTile([pinned, other], { ...other, x: 0 }), [pinned, other]);
  assert.deepEqual(placeTile([pinned, other], { ...pinned, y: 8 }), [pinned, other]);
  assert.equal(placeTile([pinned, other], { ...pinned, pinned: false })[0].pinned, false);
});

