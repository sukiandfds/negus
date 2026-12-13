import { useState } from "react";
import { readLocalCache } from "../../shared/state/localCache";
import { useWorkspacePreference } from "./useWorkspacePreference";
import legacyOperations from "./legacyOperations.json";
import type { SessionDetail } from "../conversations/model/types";
import type { ExecutionStatus } from "../execution/model/types";
import { automationTile, circleImage, defaultTiles, editTile, validTiles, type DesktopTile } from "../../../../windows/server/desktop/layout.mjs";

const key = "negus:desktop-workspace:v1";
function readLegacy(): DesktopTile[] {
  const cached = readLocalCache(key, validTiles);
  if (!cached) return [...defaultTiles, automationTile];
  return cached.map(tile => {
    if (tile.kind !== "content") return tile;
    if (tile.title === "选区 1" && tile.x === 6 && tile.y === 0 && tile.w === 6
      && /自动化|定时任务|周期任务/.test([tile.request?.text, tile.preview?.text, tile.content?.text].join("\n")))
      return { ...tile, kind: "automations", title: "自动化任务", request: undefined, preview: undefined };
    if (tile.id === "e856f588-92f2-4965-899a-39ac68ebfdaa" && !tile.image && !tile.clock)
      return { ...tile, image: circleImage, request: undefined };
    const legacy = legacyOperations.find(op => op.regionId === tile.id && !tile.appliedOperations?.includes(op.id));
    if (!legacy) return tile;
    return { ...tile, clock: legacy.clock, image: legacy.image as DesktopTile["image"], request: undefined,
      appliedOperations: [...(tile.appliedOperations || []), legacy.id] };
  });
}

export function useDesktopWorkspace(session: SessionDetail | null, status: ExecutionStatus) {
  const [tiles, setTiles, storageError] = useWorkspacePreference("tiles", readLegacy, key);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const update = (tile: DesktopTile) => setTiles(editTile(tiles, { id: tile.id, changes: tile }));
  const remove = (id: string) => {
    setTiles(editTile(tiles, { id, remove: true }));
    if (id === selectedId) setSelectedId(null);
  };
  const requestLabel = (tile: DesktopTile) => {
    const request = tile.request;
    if (!request) return "";
    if (!session || session.threadId !== request.threadId) return "已提交需求";
    const message = session.messages.find((entry) => entry.role === "user" && entry.text === request.text && !request.after.includes(entry.id));
    if (!message) return "等待处理";
    if (message.turnId && message.turnId === status.turnId && status.threadId === request.threadId) {
      if (status.active) return status.label || "正在处理需求";
      if (["failed", "systemError", "interrupted"].includes(status.phase)) return "处理未完成，点此继续";
    }
    if (message.turnId && session.messages.some((entry) => entry.role === "assistant" && entry.turnId === message.turnId && !entry.superseded)) return "助手已回复，点此继续修改";
    return "需求已提交";
  };
  return { tiles, selectedId, setSelectedId, update, remove, storageError, requestLabel };
}
