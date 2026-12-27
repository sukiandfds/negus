import { maxFiles, maxUploadBytes } from "../../../../../windows/server/media/attachment-limits.mjs";
import { selectDraftAttachments, selectDraftImage } from "../../../../../windows/server/media/draft-attachments.mjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { rememberSentImage } from "../data/sentImagePreviews";
import { uploadAttachment } from "../data/attachmentApi";
import { isImageFile, prepareImage } from "../data/imageUpload";
import { withAccessToken } from "../../../shared/api/http";
import type { MediaFile } from "../../../shared/model/media";

export interface DraftAttachment {
  id: string;
  file: File | MediaFile;
  previewUrl: string;
  image?: { current: HTMLImageElement | null };
  phase?: "上传中" | "已上传" | "上传失败";
}

export const canIncludeOriginal = (item: DraftAttachment) => Boolean(item.previewUrl) && item.file instanceof File;

let nextDraftId = 1;

export function useAttachmentDraft() {
  const [attachments, setAttachments] = useState<DraftAttachment[]>([]);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadSlow, setUploadSlow] = useState(false);
  const attachmentsRef = useRef(attachments);
  const includeOriginal = useRef(false);
  const transfers = useRef(new Map<string, { controller: AbortController; submit: () => void; result: Promise<MediaFile> }>());
  const uploadPromiseRef = useRef<Promise<MediaFile[]> | null>(null);

  const uploadSlowTimerRef = useRef(0);
  attachmentsRef.current = attachments;

  useEffect(() => () => {
    window.clearTimeout(uploadSlowTimerRef.current);
    for (const transfer of transfers.current.values()) transfer.controller.abort();
    transfers.current.clear();
    for (const attachment of attachmentsRef.current) {
      if (attachment.previewUrl) URL.revokeObjectURL(attachment.previewUrl);
    }
  }, []);

  const start = useCallback((attachment: DraftAttachment, sending = false): Promise<MediaFile> => {
    if (!(attachment.file instanceof File)) return Promise.resolve(attachment.file);
    const existing = transfers.current.get(attachment.id);
    if (existing) {
      if (sending) existing.submit();
      return existing.result;
    }
    const controller = new AbortController();
    const phase = (value: DraftAttachment["phase"]) => {
      if (!attachmentsRef.current.some(item => item.id === attachment.id)) return;
      const next = attachmentsRef.current.map(item => item.id === attachment.id ? { ...item, phase: value } : item);
      attachmentsRef.current = next;
      setAttachments(next);
    };
    let submit!: () => void;
    const submitted = new Promise<void>(resolve => { submit = resolve; });
    controller.signal.addEventListener("abort", submit, { once: true });
    if (sending) submit();
    const original = attachment.file;
    const upload = (file: File) => uploadAttachment(file, controller.signal, submitted, () => phase("上传中"));
    const encoded = isImageFile(original) ? prepareImage(original, controller.signal) : null;
    const transfer = encoded ? submitted.then(async () => {
      controller.signal.throwIfAborted();
      const file = await selectDraftImage(original, encoded, includeOriginal.current);
      controller.signal.throwIfAborted();
      const media = await upload(file);
      if (file !== original && media.id.startsWith("cos.")) return { ...media, url: media.url + "?webpOnly=1" };
      return media;
    }) : upload(original);
    let settled = false;
    let timeout = 0;
    let cancel!: () => void;
    const stopped = new Promise<never>((_, reject) => {
      cancel = () => reject(controller.signal.reason);
      controller.signal.addEventListener("abort", cancel, { once: true });
    });
    void submitted.then(() => {
      if (settled || controller.signal.aborted) return;
      timeout = window.setTimeout(() => {
        controller.abort(new Error("附件准备或上传超时，请检查网络后再次发送"));
      }, 60000);
    });
    const result = Promise.race([transfer, stopped]).then(file => {
      if (!controller.signal.aborted) phase("已上传");
      return file;
    }).catch(reason => {
      if (transfers.current.get(attachment.id)?.controller === controller) {
        transfers.current.delete(attachment.id);
        phase("上传失败");
      }
      throw reason;
    }).finally(() => {
      settled = true;
      window.clearTimeout(timeout);
      controller.signal.removeEventListener("abort", cancel);
    });
    transfers.current.set(attachment.id, { result, controller, submit });
    return result;
  }, []);

  const addFiles = useCallback((files: FileList | File[]) => {
    if (uploadPromiseRef.current) return;
    const selected = Array.from(files);
    const current = attachmentsRef.current;
    const room = Math.max(0, maxFiles - current.length);
    const accepted = selected.filter((file) => file.size <= maxUploadBytes).slice(0, room);
    setError("");
    if (accepted.length !== selected.length) {
      setError(selected.some((file) => file.size > maxUploadBytes)
        ? "每个附件不能超过 20 MB，最多选择 6 个"
        : "一次最多选择 6 个附件");
    }
    const next = [...current, ...accepted.map((file) => ({
        id: `draft-${Date.now().toString(36)}-${nextDraftId++}`,
        file,
        previewUrl: isImageFile(file) ? URL.createObjectURL(file) : "",
        image: { current: null },
      }))];
    attachmentsRef.current = next;
    setAttachments(next);
    for (const item of next.slice(current.length)) void start(item).catch(() => {});
  }, [start]);

  const restoreFiles = useCallback((files: MediaFile[]) => {
    includeOriginal.current = false;
    const next = files.map(file => ({ id: file.id, file, previewUrl: file.mimeType.startsWith("image/") ? withAccessToken(file.url, { preview: "1" }) : "" }));
    attachmentsRef.current = next;
    setAttachments(next);
    setError("");
  }, []);

  const removeFile = useCallback((id: string) => {
    if (uploadPromiseRef.current) return;
    const current = attachmentsRef.current;
    const removed = current.find((attachment) => attachment.id === id);
    if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
    transfers.current.get(id)?.controller.abort();
    transfers.current.delete(id);
    const { attachments:next, includeOriginal:keepOriginal } = selectDraftAttachments(current,{
      remove:id,includeOriginal:includeOriginal.current,canUseOriginal:canIncludeOriginal,
    });
    includeOriginal.current = keepOriginal;
    attachmentsRef.current = next;
    setAttachments(next);
    setError("");
  }, []);

  const clear = useCallback((retained?: Set<string>) => {
    includeOriginal.current = false;
    for (const attachment of attachmentsRef.current) {
      if (attachment.previewUrl && !retained?.has(attachment.previewUrl)) URL.revokeObjectURL(attachment.previewUrl);
    }
    attachmentsRef.current = [];
    for (const transfer of transfers.current.values()) transfer.controller.abort();
    transfers.current.clear();
    setAttachments([]);
    setError("");
  }, []);

  const uploadAll = useCallback(() => {
    if (uploadPromiseRef.current) return uploadPromiseRef.current;

    setUploading(true);
    setUploadSlow(false);
    setError("");
    uploadSlowTimerRef.current = window.setTimeout(() => setUploadSlow(true), 10000);
    const operation = Promise.all(attachmentsRef.current.map(item => start(item, true))).catch((reason) => {
      if (reason instanceof DOMException && reason.name === "AbortError") throw reason;
      setError(reason instanceof Error ? reason.message : "附件上传失败");
      throw reason;
    }).finally(() => {
      window.clearTimeout(uploadSlowTimerRef.current);
      uploadSlowTimerRef.current = 0;

      uploadPromiseRef.current = null;
      setUploading(false);
      setUploadSlow(false);
    });
    uploadPromiseRef.current = operation;
    return operation;
  }, [start]);

  const cancelUpload = useCallback(() => {
    for (const item of attachmentsRef.current) {
      if (item.phase !== "已上传") transfers.current.get(item.id)?.controller.abort();
    }
  }, []);

  const prepareMessageAttachments = () => {
    const items = attachmentsRef.current.slice();
    const temporary: string[] = [];
    const previews = items.map(({ id, file, previewUrl, image }) => {
      if (!(file instanceof File)) return file;
      const url = previewUrl || URL.createObjectURL(file);
      if (!previewUrl) temporary.push(url);
      const dimensions = image?.current?.naturalWidth
        ? { width: image.current.naturalWidth, height: image.current.naturalHeight } : {};
      return { id, ...dimensions, name: file.name, mimeType: file.type || "application/octet-stream", url };
    });
    const finishUpload = async (submissionId: string) => {
      const files = await uploadAll();
      const retained = new Set<string>();
      let imageIndex = 0;
      files.forEach((media, index) => {
        if (!media.mimeType.startsWith("image/")) return;
        const { file, previewUrl } = items[index];
        if (file instanceof File && previewUrl) {
          rememberSentImage(submissionId, imageIndex, previewUrl, file.size);
          retained.add(previewUrl);
        }
        ++imageIndex;
      });
      clear(retained);
      return files;
    };
    return { previews, finishUpload, dispose: () => temporary.forEach(url => URL.revokeObjectURL(url)) };
  };

  return {
    attachments, error, uploading, uploadSlow, includeOriginal,
    addFiles, restoreFiles, removeFile, clear, uploadAll, prepareMessageAttachments, cancelUpload, setError,
  };
}
