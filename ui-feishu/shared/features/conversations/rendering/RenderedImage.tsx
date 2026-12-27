import { usePreviewUrls } from "./usePreviewUrls";
import { recordUse } from "../../../shared/api/recordUse";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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

type ImageProps = {
  source: string;
  alt: string;
  width?: number;
  height?: number;
  submissionId?: string;
  imageIndex?: number;
};

const visibilityCallbacks = new WeakMap<Element, (visible: boolean) => void>();
let observer: IntersectionObserver | undefined;

export function RenderedImage(props: ImageProps) {
  const { submissionId, imageIndex } = props;
  const retained = useRef<{ submissionId?: string; imageIndex?: number; preview: ReturnType<typeof sentImage> }>(undefined);
  const previous = retained.current;
  const preview = sentImage(submissionId, imageIndex) ??
    (previous && previous.submissionId === submissionId && previous.imageIndex === imageIndex ? previous.preview : undefined);
  useLayoutEffect(() => {
    retained.current = { submissionId, imageIndex, preview };
    return retainSentImage(preview);
  }, [submissionId, imageIndex, preview]);
  return <ImageSource key={submissionId ? imageIndex : props.source} {...props} previewUrl={preview?.url} />;
}

function ImageSource({ source, alt, width, height, previewUrl }: ImageProps & {
  previewUrl?: string;
}) {
  const media = source.startsWith("/api/media/");
  const localThumbnail = withAccessToken(source, media ? { preview: "1" } : undefined);
  const localDisplay = withAccessToken(source, media ? { preview: "display" } : undefined);
  const [measured, setDimensions] = useState<ImageDimensions | null>(null);
  const dimensions = validDimension(width) && validDimension(height) ? { width, height }
    : measured || imageDimensionsCache.get(source) || getSourceDimensions(source);
  const [observed, setVisible] = useState<boolean>();
  const visible = observed === true;
  const [isOpen, setIsOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const viewerImage = useRef<HTMLSpanElement>(null);
  const [decoded, setDecoded] = useState<HTMLImageElement>();
  const displayJob = useRef<HTMLImageElement>(undefined);
  const keepDisplay = useRef(false);
  const [loadedThumbnail, setLoadedThumbnail] = useState<string>();
  const { thumbnail, display, fail } = usePreviewUrls(source, localThumbnail, localDisplay, visible);
  const displayUrl = display && !display.failed ? display.url : undefined;
  const ready = decoded && displayUrl && decoded.getAttribute("src") === displayUrl ? decoded : undefined;
  // The already decoded draft can paint before the first visibility callback.
  // Keep remote loads gated and release the preview when observed off screen.
  const localPreview = observed !== false ? previewUrl ?? (source.startsWith("blob:") ? source : undefined) : undefined;
  const showingLocal = !!localPreview && (!thumbnail || (localPreview !== thumbnail.url && loadedThumbnail !== thumbnail.url));
  const thumbnailFailed = thumbnail?.failed && !showingLocal;
  const failed = !source || (thumbnailFailed && display?.failed);
  const imageClass = thumbnailFailed || !source ? styles.imageFailed : dimensions ? styles.imageReady : styles.imagePending;

  useLayoutEffect(() => {
    const element = button.current!;
    // A positive threshold excludes edge contact and honors ancestor scroll clipping.
    observer ??= new IntersectionObserver(entries => {
      for (const entry of entries) visibilityCallbacks.get(entry.target)?.(entry.intersectionRatio > 0);
    }, { threshold: Number.MIN_VALUE });
    visibilityCallbacks.set(element, setVisible);
    observer.observe(element);
    return () => { observer!.unobserve(element); visibilityCallbacks.delete(element); };
  }, []);

  useLayoutEffect(() => () => { displayJob.current = undefined; }, [displayUrl]);

  useLayoutEffect(() => {
    keepDisplay.current = visible || isOpen;
    if (!keepDisplay.current) {
      if (decoded && displayJob.current === decoded) {
        decoded.removeAttribute("src");
        displayJob.current = undefined;
        setDecoded(undefined);
      }
      return;
    }
    if (!displayUrl || displayJob.current) return;
    const image = new Image();
    displayJob.current = image;
    image.fetchPriority = "low";
    image.referrerPolicy = "no-referrer";
    image.src = displayUrl;
    void image.decode().then(() => {
      if (displayJob.current !== image) return;
      if (keepDisplay.current) setDecoded(image);
      else {
        image.removeAttribute("src");
        displayJob.current = undefined;
      }
    }, () => {
      if (displayJob.current !== image) return;
      displayJob.current = undefined;
      fail("display", displayUrl);
    });
  }, [displayUrl, visible, isOpen, decoded]);

  useLayoutEffect(() => {
    if (!isOpen || !ready) return;
    ready.alt = alt;
    viewerImage.current?.append(ready);
    return () => ready.remove();
  }, [isOpen, ready, alt]);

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
        ref={button}
        type="button"
        className={`${styles.imageThumbnail} ${imageClass}`}
        style={dimensions && !failed ? {
          width: Math.min(100, dimensions.width, 100 * dimensions.width / dimensions.height),
          aspectRatio: dimensions.width + " / " + dimensions.height,
        } : undefined}
        onClick={openViewer}
        aria-label={failed ? "图片无法显示" : `查看大图${alt ? `：${alt}` : ""}`}
        disabled={failed}
      >
        {showingLocal && thumbnail && !thumbnail.failed && localPreview !== thumbnail.url &&
          <img src={thumbnail.url} alt="" className={styles.thumbnailLoading}
            onLoad={() => setLoadedThumbnail(thumbnail.url)} onError={() => fail("thumbnail", thumbnail.url)} />}
        {showingLocal || (thumbnail && !thumbnail.failed) ? (
          <img
            src={showingLocal ? localPreview : thumbnail?.url}
            alt={alt}
            fetchPriority="high"
            width={dimensions?.width}
            height={dimensions?.height}
            onLoad={(event) => {
              if (measured) return;
              const next = {
                width: event.currentTarget.naturalWidth,
                height: event.currentTarget.naturalHeight,
              };
              if (!validDimension(next.width) || !validDimension(next.height)) return;
              rememberImageDimensions(source, next);
              setDimensions(next);
            }}
            referrerPolicy="no-referrer"
            onError={() => { if (thumbnail && !showingLocal) fail("thumbnail", thumbnail.url); }}
          />
        ) : !source || thumbnailFailed ? (
          <span className={styles.imageError}><ImageOff aria-hidden="true" />图片无法显示</span>
        ) : null}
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
          <span className={styles.viewerImage} ref={viewerImage} onClick={event => { if (event.target === ready) event.stopPropagation(); }}>
            {!ready && <span role="status">{display?.failed ? "大图加载失败" : "正在加载大图…"}</span>}
          </span>
        </div>,
        document.body,
      )}
    </>
  );
}
