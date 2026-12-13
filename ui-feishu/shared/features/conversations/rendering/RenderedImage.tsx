import { recordUse } from "../../../shared/api/recordUse";
import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, ImageDown, ImageOff, X } from "lucide-react";
import { retainSentImage, sentImage } from "../../attachments/data/sentImagePreviews";
import { withAccessToken } from "../../../shared/api/http";
import styles from "./ContentRenderer.module.css";

const IMAGE_VIEWER_HISTORY_KEY = "codexImageViewer";

interface ImageDimensions { width: number; height: number }

const imageDimensionsCache = new Map<string, ImageDimensions>();

function validDimension(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function getSourceDimensions(source: string): ImageDimensions | null {
  try {
    const url = new URL(source, "http://local");
    const width = Number(url.searchParams.get("w"));
    const height = Number(url.searchParams.get("h"));
    return validDimension(width) && validDimension(height) ? { width, height } : null;
  } catch {
    return null;
  }
}

function rememberImageDimensions(source: string, dimensions: ImageDimensions) {
  if (imageDimensionsCache.size >= 200) {
    const oldest = imageDimensionsCache.keys().next().value;
    if (oldest) imageDimensionsCache.delete(oldest);
  }
  imageDimensionsCache.set(source, dimensions);
}

type ImageLayout = "default" | "gallery" | "single";

export function RenderedImage({
  source,
  alt,
  width,
  height,
  layout = "default",
  submissionId, imageIndex,
}: {
  source: string;
  alt: string;
  width?: number;
  height?: number;
  layout?: ImageLayout;
  submissionId?: string;
  imageIndex?: number;
}) {
  const media = source.startsWith("/api/media/");
  const preview = sentImage(submissionId, imageIndex);
  useLayoutEffect(() => retainSentImage(preview), [preview]);
  const thumbnailUrl = preview?.url || withAccessToken(source, media ? { preview: "1" } : undefined);
  const [dimensions, setDimensions] = useState<ImageDimensions | null>(() => {
    if (validDimension(width) && validDimension(height)) return { width, height };
    return getSourceDimensions(source) || imageDimensionsCache.get(source) || null;
  });
  const [failed, setFailed] = useState(!source);
  const [isOpen, setIsOpen] = useState(false);
  const imageClass = failed ? styles.imageFailed : dimensions ? styles.imageReady : styles.imagePending;
  const layoutClass = layout === "gallery" ? styles.galleryImage : layout === "single" ? styles.singleImage : "";

  useEffect(() => {
    if (!isOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeViewer();
    };
    const handlePopState = () => setIsOpen(false);

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("popstate", handlePopState);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("popstate", handlePopState);
      if (window.history.state?.[IMAGE_VIEWER_HISTORY_KEY]) {
        const nextState = { ...window.history.state };
        delete nextState[IMAGE_VIEWER_HISTORY_KEY];
        window.history.replaceState(nextState, "");
      }
    };
  }, [isOpen]);

  const openViewer = () => {
    if (failed) return;
    window.history.pushState({ ...window.history.state, [IMAGE_VIEWER_HISTORY_KEY]: true }, "");
    setIsOpen(true);
    recordUse("image_view");
  };

  const closeViewer = () => {
    if (window.history.state?.[IMAGE_VIEWER_HISTORY_KEY]) window.history.back();
    else setIsOpen(false);
  };

  return (
    <>
      <button
        type="button"
        className={`${styles.imageThumbnail} ${imageClass} ${layoutClass}`}
        onClick={openViewer}
        aria-label={failed ? "图片无法显示" : `查看大图${alt ? `：${alt}` : ""}`}
        disabled={failed}
      >
        {!failed ? (
          <img
            src={thumbnailUrl}
            alt={alt}
            loading={preview || source.startsWith("blob:") ? "eager" : "lazy"}
            width={dimensions?.width}
            height={dimensions?.height}
            onLoad={(event) => {
              setFailed(false);
              if (dimensions) return;
              const next = {
                width: event.currentTarget.naturalWidth,
                height: event.currentTarget.naturalHeight,
              };
              if (!validDimension(next.width) || !validDimension(next.height)) return;
              rememberImageDimensions(source, next);
              setDimensions(next);
            }}
            onError={() => setFailed(true)}
          />
        ) : (
          <span className={styles.imageError}><ImageOff aria-hidden="true" />图片无法显示</span>
        )}
      </button>
      {isOpen && createPortal(
        <div className={styles.imageViewer} role="dialog" aria-modal="true" aria-label={alt || "查看大图"} onClick={closeViewer}>
          <button
            type="button"
            className={styles.imageViewerClose}
            onClick={(event) => {
              event.stopPropagation();
              closeViewer();
            }}
            aria-label="关闭大图"
            title="关闭"
            autoFocus
          >
            <X aria-hidden="true" />
          </button>
          {media && <div className={styles.imageActions} onClick={event => event.stopPropagation()}>
            <a href={withAccessToken(source, { preview: "display", save: "1" })}><ImageDown aria-hidden="true" />保存图片</a>
            {!/[?&]webpOnly=1(?:&|$)/u.test(source) && <a href={withAccessToken(source, { download: "1" })}><Download aria-hidden="true" />下载原图</a>}
          </div>}
          <img src={withAccessToken(source, media ? { preview: "display" } : undefined)} alt={alt} onClick={(event) => event.stopPropagation()} />
        </div>,
        document.body,
      )}
    </>
  );
}
