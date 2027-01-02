import { usePreviewUrls } from "./usePreviewUrls";
import { recordUse } from "../../../shared/api/recordUse";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { TransformComponent, TransformWrapper } from "react-zoom-pan-pinch";
import { ChevronLeft, ChevronRight, Download, ImageDown, ImageOff, X } from "lucide-react";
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

// Keep the existing lazy loader for each image, including off-screen neighbours.
type Viewer = {
  source: string;
  alt: string;
  mount: (host: HTMLDivElement | null) => void;
  scale: { current: number };
};
const viewers = new WeakMap<HTMLButtonElement, Viewer>();
const visibilityCallbacks = new WeakMap<Element, (visible: boolean) => void>();
let observer: IntersectionObserver | undefined;

// The transcript may enrich the same media reference with layout metadata.
function imageIdentity(source: string) {
  if (!source.startsWith("/api/media/") || !source.includes("?")) return source;
  const url = new URL(source, "http://local");
  url.searchParams.delete("w");
  url.searchParams.delete("h");
  return url.pathname + url.search;
}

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
  return <ImageSource key={submissionId ? imageIndex : imageIdentity(props.source)} {...props} previewUrl={preview?.url} />;
}

function ImageSource({ source, alt, width, height, previewUrl }: ImageProps & {
  previewUrl?: string;
}) {
  const media = source.startsWith("/api/media/");
  const identity = imageIdentity(source);
  const localThumbnail = withAccessToken(source, media ? { preview: "1" } : undefined);
  const localDisplay = withAccessToken(source, media ? { preview: "display" } : undefined);
  const [measured, setDimensions] = useState<ImageDimensions | null>(null);
  const dimensions = validDimension(width) && validDimension(height) ? { width, height }
    : measured || imageDimensionsCache.get(source) || getSourceDimensions(source);
  const [observed, setVisible] = useState<boolean>();
  const visible = observed === true;
  const [gallery, setGallery] = useState<{ index: number; items: HTMLButtonElement[] }>();
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const isOpen = !!host;
  const current = gallery && viewers.get(gallery.items[gallery.index]);
  const [openingPreview, setOpeningPreview] = useState<string>();
  const stage = useRef<HTMLDivElement>(null);
  const scale = useRef(1);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const viewerImage = useRef<HTMLSpanElement>(null);
  const [decoded, setDecoded] = useState<{ source: string; image: HTMLImageElement }>();
  const displayJob = useRef<HTMLImageElement>(undefined);
  const keepDisplay = useRef(false);
  const seen = useRef(false);
  const [draftFailed, setDraftFailed] = useState(false);
  const [painted, setPainted] = useState<string>();
  const { thumbnail, display, fail, markPainted } = usePreviewUrls(identity, localThumbnail, localDisplay, visible || isOpen);
  const displayUrl = display && !display.failed ? display.url : undefined;
  const ready = decoded?.source === identity ? decoded.image : undefined;
  // A transient visibility change must not permanently discard the sent preview.
  // Keep the draft node over its replacement until the server thumbnail is ready.
  const draft = source.startsWith("blob:") ? source : previewUrl;
  const showingLocal = !!draft && !draftFailed && (observed !== false || seen.current) && painted !== identity;
  const serverThumb = thumbnail && !thumbnail.failed && !thumbnail.url.startsWith("blob:") ? thumbnail.url : undefined;
  const thumbnailFailed = (thumbnail?.failed || (draftFailed && source.startsWith("blob:"))) && !showingLocal;
  const failed = !source || (thumbnailFailed && display?.failed);
  const imageClass = thumbnailFailed || !source ? styles.imageFailed : dimensions ? styles.imageReady : styles.imagePending;

  useLayoutEffect(() => {
    const element = button.current!;
    // A positive threshold excludes edge contact and honors ancestor scroll clipping.
    observer ??= new IntersectionObserver(entries => {
      for (const entry of entries) visibilityCallbacks.get(entry.target)?.(entry.intersectionRatio > 0);
    }, { threshold: Number.MIN_VALUE });
    visibilityCallbacks.set(element, visible => {
      // The observer fires after a returning thumbnail's first paint.
      // Never clear an already visible draft before its replacement is ready.
      if (visible) seen.current = true;
      setVisible(visible);
    });
    observer.observe(element);
    return () => { observer!.unobserve(element); visibilityCallbacks.delete(element); };
  }, []);

  useLayoutEffect(() => () => {
    const job = displayJob.current;
    displayJob.current = undefined;
    if (job && !job.complete) job.removeAttribute("src");
  }, [identity, displayUrl]);

  useLayoutEffect(() => {
    keepDisplay.current = visible || isOpen;
    if (!keepDisplay.current) {
      if (decoded) {
        decoded.image.removeAttribute("src");
        displayJob.current = undefined;
        setDecoded(undefined);
      }
      return;
    }
    if (!displayUrl || displayJob.current || ready) return;
    const image = new Image();
    displayJob.current = image;
    image.fetchPriority = isOpen ? "high" : "low";
    image.referrerPolicy = "no-referrer";
    image.src = displayUrl;
    void image.decode().then(() => {
      if (displayJob.current !== image) return;
      if (keepDisplay.current) setDecoded({ source: identity, image });
      else {
        image.removeAttribute("src");
        displayJob.current = undefined;
      }
    }, () => {
      if (displayJob.current !== image) return;
      displayJob.current = undefined;
      fail("display", displayUrl);
    });
  }, [displayUrl, visible, isOpen, decoded, identity]);

  useLayoutEffect(() => {
    if (!display?.remote || ready || !(visible || isOpen)) return;
    const timer = setTimeout(() => fail("display", display.url), 5000);
    return () => clearTimeout(timer);
  }, [display, ready, visible, isOpen]);

  useLayoutEffect(() => {
    if (!host || !ready) return;
    ready.alt = alt;
    ready.draggable = false;
    ready.className = openingPreview ? styles.displayUpgrade : "";
    viewerImage.current?.append(ready);
    return () => ready.remove();
  }, [host, ready, alt, openingPreview]);

  const neighbours = () => {
    const node = button.current!;
    const scope = node.closest("section[aria-live='off']") ?? node.closest("." + styles.content) ?? node.parentElement;
    const items = Array.from(scope?.querySelectorAll<HTMLButtonElement>("button." + styles.imageThumbnail) ?? [])
      .filter(item => viewers.has(item) && !item.disabled && item.getClientRects().length);
    return { items, index: items.indexOf(node) };
  };
  const move = (step: number) => {
    setGallery(last => {
      if (!last) return last;
      const index = last.index + step;
      return viewers.has(last.items[index]) ? { ...last, index } : last;
    });
  };

  const release = () => {
    swipe.current = null;
    stage.current?.removeAttribute("data-dragging");
    stage.current?.style.removeProperty("--drag");
  };

  const viewing = !!gallery;
  useEffect(() => {
    if (!viewing) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeViewer();
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        move(event.key === "ArrowLeft" ? -1 : 1);
      }
    };
    const handlePopState = () => setGallery(undefined);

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
  }, [viewing]);

  useLayoutEffect(() => {
    const node = button.current!;
    viewers.set(node, { source, alt, mount: setHost, scale });
    return () => { viewers.delete(node); };
  }, [source, alt]);

  useLayoutEffect(() => {
    if (!host) return;
    scale.current = 1;
    const img = Array.from(button.current?.querySelectorAll("img") ?? []).find(img => img.naturalWidth);
    setOpeningPreview(img?.currentSrc);
    if (displayJob.current) displayJob.current.fetchPriority = "high";
  }, [host]);

  useEffect(() => {
    if (gallery) recordUse("image_view");
  }, [gallery]);

  const openViewer = () => {
    if (failed) return;
    const { items, index } = neighbours();
    if (index < 0) return;
    window.history.pushState({ ...window.history.state, [IMAGE_VIEWER_HISTORY_KEY]: true }, "");
    setGallery({ index, items });
  };

  const loaded = (img: HTMLImageElement) => {
    if (isOpen && !ready && !openingPreview) setOpeningPreview(img.currentSrc);
    if (measured) return;
    const next = { width: img.naturalWidth, height: img.naturalHeight };
    if (!validDimension(next.width) || !validDimension(next.height)) return;
    rememberImageDimensions(source, next);
    setDimensions(next);
  };

  const closeViewer = () => {
    if (window.history.state?.[IMAGE_VIEWER_HISTORY_KEY]) window.history.back();
    else setGallery(undefined);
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
        {showingLocal && <img key="draft" src={draft} alt={alt} onLoad={event => loaded(event.currentTarget)}
          onError={() => setDraftFailed(true)} />}
        {serverThumb && <img key="thumbnail" src={serverThumb} alt={showingLocal ? "" : alt}
          style={showingLocal ? { position: "absolute", visibility: "hidden" } : undefined}
          fetchPriority="high" width={dimensions?.width} height={dimensions?.height}
          onLoad={event => {
            const img = event.currentTarget;
            markPainted(serverThumb);
            loaded(img);
            if (draft) {
              const reveal = () => {
                if (img.isConnected && img.getAttribute("src") === serverThumb && img.naturalWidth) setPainted(identity);
              };
              void img.decode().then(reveal, reveal);
            }
          }}
          referrerPolicy="no-referrer" onError={() => fail("thumbnail", serverThumb)} />}
        {(!source || thumbnailFailed) &&
          <span className={styles.imageError}><ImageOff aria-hidden="true" />图片无法显示</span>}
      </button>
      {gallery && current && createPortal(
        <div className={styles.imageViewer} role="dialog" aria-modal="true" aria-label={current.alt || "查看大图"} onClick={closeViewer}>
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
          {current.source.startsWith("/api/media/") && <div className={styles.imageActions} onClick={event => event.stopPropagation()}>
            <a href={withAccessToken(current.source, { preview: "display", save: "1" })}><ImageDown aria-hidden="true" />保存图片</a>
            {!/[?&]webpOnly=1(?:&|$)/u.test(current.source) && <a href={withAccessToken(current.source, { download: "1" })}><Download aria-hidden="true" />下载原图</a>}
          </div>}
          {gallery && gallery.items.length > 1 && <div className={styles.imageNav} onClick={e => e.stopPropagation()}>
            <button type="button" aria-label="上一张" disabled={gallery.index <= 0} onClick={() => move(-1)}><ChevronLeft /></button>
            <span aria-live="polite">{gallery.index + 1} / {gallery.items.length}</span>
            <button type="button" aria-label="下一张" disabled={gallery.index >= gallery.items.length - 1} onClick={() => move(1)}><ChevronRight /></button>
          </div>}
          <div className={styles.imageStage} ref={stage} onClick={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}
            onTouchStartCapture={e => {
              release();
              const point = e.touches[0];
              if (e.touches.length === 1 && current.scale.current <= 1.001) {
                swipe.current = { x: point.clientX, y: point.clientY };
              }
            }}
            onTouchMoveCapture={e => {
              const start = swipe.current;
              if (!start || e.touches.length !== 1) return;
              const dx = e.touches[0].clientX - start.x;
              const dy = e.touches[0].clientY - start.y;
              if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) return release();
              const edge = !gallery.items[gallery.index + (dx < 0 ? 1 : -1)];
              e.currentTarget.dataset.dragging = "";
              e.currentTarget.style.setProperty("--drag", (edge ? dx * .18 : dx) + "px");
            }}
            onTouchCancelCapture={release}
            onTouchEndCapture={e => {
              const start = swipe.current;
              release();
              if (!start || e.touches.length || current.scale.current > 1.001) return;
              const dx = e.changedTouches[0].clientX - start.x;
              const dy = e.changedTouches[0].clientY - start.y;
              if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.4) move(dx < 0 ? 1 : -1);
            }}>
            {[-1, 0, 1].map(offset => {
              const index = gallery.index + offset;
              const slide = viewers.get(gallery.items[index]);
              return slide && <div key={index} className={styles.imageSlide} ref={slide.mount}
                aria-hidden={offset !== 0} style={{ transform: `translate3d(calc(${offset * 100}% + var(--drag, 0px)),0,0)` }} />;
            })}
          </div>
        </div>,
        document.body,
      )}
      {host && createPortal(
            <TransformWrapper minScale={1} maxScale={8} wheel={{ step: 0.002 }} disablePadding doubleClick={{ mode: "toggle" }}
              onTransform={(_, state) => { scale.current = state.scale; }}>
              <TransformComponent wrapperStyle={{ width: "100%", height: "100%" }} contentStyle={{ width: "100%", height: "100%" }}>
                <span className={styles.viewerImage} ref={viewerImage}>
                  {openingPreview && <img src={openingPreview} alt={ready ? "" : alt} draggable={false} referrerPolicy="no-referrer"
                    className={ready ? styles.previewCovered : undefined} onError={() => setOpeningPreview(undefined)} />}
                  {!ready && (!openingPreview || display?.failed) && <span role="status">{display?.failed ? "大图加载失败" : "正在加载大图…"}</span>}
                </span>
              </TransformComponent>
            </TransformWrapper>,
        host,
      )}
    </>
  );
}
