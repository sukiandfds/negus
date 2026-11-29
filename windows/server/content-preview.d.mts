interface FileInfo { name?: string; mimeType?: string }
interface PreviewBlock { type: string; text?: string; name?: string; file?: FileInfo }
export function fileLabel(block: PreviewBlock): string;
export function contentPreview(message?: {text?: string; blocks?: PreviewBlock[]; attachments?: FileInfo[]}): string;
