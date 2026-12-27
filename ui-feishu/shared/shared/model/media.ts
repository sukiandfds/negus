export interface MediaFile {
  id: string;
  name: string;
  mimeType: string;
  url: string;
  width?: number;
  height?: number;
  htmlPreview?: { url: string; expiresAt: string } | { error: string };
  readStatus?: "native" | "ready" | "unsupported" | "failed";
  readError?: string;
}
