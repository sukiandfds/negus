import type { Conversation } from '../../../ui-feishu/shared/features/project-directory/model/workspaceTypes';

export function byLatest(a: Conversation, b: Conversation): number;
export function conversationKey(item: Conversation): string;
export function pinKey(item: Conversation): string;
export function sortPinned(items: Conversation[], times: ReadonlyMap<string, number>): Conversation[];
