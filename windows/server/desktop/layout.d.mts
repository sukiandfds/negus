import type { SessionMessage } from "../../../ui-feishu/shared/features/conversations/model/types";

export const COLUMNS: 12;
export const ROW: 32;
export interface DesktopRect { x: number; y: number; w: number; h: number }
export interface DesktopTile extends DesktopRect {
  id: string; kind: "tasks" | "content" | "automations"; title: string; pinned?: boolean;
  content?: SessionMessage;
  shape?: "rectangle" | "circle";
  image?: { src: string; alt: string; shape: "circle" | "rectangle" };
  clock?: { timeZone: string };
  appliedOperations?: string[];
  preview?: SessionMessage;
  request?: { threadId: string; text: string; after: string[]; state: "waiting" | "failed" };
}
export const defaultTiles: DesktopTile[];
export const automationTile: DesktopTile;
export const circleImage: NonNullable<DesktopTile["image"]>;
export function clampRect(rect: DesktopRect): DesktopRect;
export function overlaps(a: DesktopRect, b: DesktopRect): boolean;
export function nextRegionTitle(tiles: DesktopTile[]): string;
export function placeTile(tiles: DesktopTile[], tile: DesktopTile): DesktopTile[];
export function editTile(tiles: DesktopTile[], edit: { id: string } & (
  { remove: true } | { changes: Partial<DesktopTile>; display?: "clock" | "logo" | "image" | "blank"; image?: { src: string; alt: string } }
)): DesktopTile[];
export function validTiles(value: unknown): value is DesktopTile[];
export function tileLabel(tile: DesktopTile): string;
export function tileMessage(tile: DesktopTile, text: string): string;
