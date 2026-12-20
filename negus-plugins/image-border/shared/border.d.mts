type Size = { width: number; height: number };
export const DEFAULT_SIZE: Size;
export const borderDefaults: { format: 'jpeg' | 'png'; quality: number; previewQuality: number; optimize: boolean; high: number; midHigh: number };
export const MAX_OUTPUT_PIXELS: number;
export function originalOutputSize(width: number, height: number): Size & { compressed: boolean };
export type BorderOptions = {
  name?: string; size?: 'default' | 'original' | 'preview'; format?: 'jpeg' | 'png'; quality?: number;
  optimize?: boolean; high?: number; midHigh?: number;
};
export function renderBorderedImage(image: HTMLImageElement, options?: BorderOptions): Promise<Size & {
  blob: Blob; source: Size; name: string; mimeType: string; compressed: boolean;
}>;
