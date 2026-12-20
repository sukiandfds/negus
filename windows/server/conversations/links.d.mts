export function chatUrl(target: { threadId: string; agentId?: string; conversationId?: string; messageId?: string }): string | undefined;
export function parseMessageLink(input: string, origins?: string[]): { threadId: string; messageId: string };
