// Drafts belong to the caller until Send. Dropping an item changes only that
// draft; an already uploaded file may be used by another message or draft.
export function selectDraftAttachments(items, { remove, includeOriginal = false, canUseOriginal }) {
  const attachments = items.filter(item => item.id !== remove);
  return { attachments, includeOriginal: includeOriginal && attachments.some(canUseOriginal) };
}

export const selectDraftImage = (original, preview, includeOriginal) => includeOriginal ? original : preview;
