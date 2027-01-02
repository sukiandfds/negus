interface FileInfo { name?: string; mimeType?: string }
interface PreviewBlock { type: string; text?: string; name?: string; file?: FileInfo }
export function fileLabel(block: PreviewBlock): string;
export function contentPreview(message?: {text?: string; blocks?: PreviewBlock[]; attachments?: FileInfo[]}): string;
export function isInternalTaskResult(text: string, preview?: boolean): boolean;
export function isVisibleTaskMessage(message: { role: string; text?: string }): boolean;
export function withMessageAuthor<T extends { role: string; authorName?: string; authorId?: string }>(
  message: T, name?: string, agentId?: string
): T;
export function quotedReply(quote: {authorName: string; text: string}, submittedText: string): string;

export function latestMessagePreview<T extends {role: string; createdAt?: string; text: string}>(messages: T[]): {
  latestMessageAt?: string;
  cachedPreview: {role: T['role']; text: string; authorId?: string; authorName?: string; displaySourceAgentId?: string};
} | undefined;

export function groupMessagePreview(message: {
  id: string; sequence?: number; type: 'agent' | 'human' | 'system'; text: string;
  authorId: string; authorName: string; attachments?: FileInfo[];
}): { id: string; sequence?: number; role: 'user' | 'assistant'; text: string;
  authorId?: string; authorName?: string } | undefined;
