export function selectDraftAttachments<T extends { id: string }>(items: T[], options: {
  remove?: string;
  includeOriginal?: boolean;
  canUseOriginal: (item: T) => boolean;
}): { attachments: T[]; includeOriginal: boolean };
export function selectDraftImage<T, P>(original: T, preview: P, includeOriginal: boolean): T | P;
