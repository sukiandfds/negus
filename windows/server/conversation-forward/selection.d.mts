import type { SessionMessage } from "../../../ui-feishu/shared/features/conversations/model/types";

type ForwardContent = { text: string; hasAttachments: boolean };
export function forwardableMessage(message: SessionMessage): ForwardContent;
export function composeForwardedMessages(source: string, items: {id: string; message: SessionMessage}[], selected: ReadonlySet<string>): ForwardContent;
export function groupForwardText(name: string, messages: {
  type: string; authorName: string; createdAt: string; text: string;
}[]): string;
