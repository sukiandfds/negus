import { openConversationCache, readCachedRecord } from "../data/conversationSnapshot";
import { fileLabel } from "../../../../../windows/server/conversations/content-preview.mjs";
import { RenderedImage } from "./RenderedImage";
export { RenderedImage } from "./RenderedImage";
import { createContext, useContext, Children, isValidElement, forwardRef, memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Download, FileText } from "lucide-react";
import ReactMarkdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ContentBlock, ImageBlock, SessionMessage } from "../model/types";
import { withAccessToken } from "../../../shared/api/http";
import styles from "./ContentRenderer.module.css";
import { CodeBlock } from "../../../components/CodeBlock";
import { MermaidBlock } from "../../../components/MermaidBlock";

import { conversationQuery, currentConversationId } from "../../../shared/api/conversationScope";

const FileLinkContext = createContext<{ threadId: string; messageId: string; conversation: string } | null>(null);

const markdownComponents: Components = {
  a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>,
  img: ({ src, alt }) => <RenderedImage source={src || ""} alt={alt || ""} />,
};

function MarkdownCode({ children, collapsible = true }: { children?: ReactNode; collapsible?: boolean }) {
  const child = Children.toArray(children)[0];
  if (!isValidElement<{ children?: ReactNode; className?: string }>(child) || typeof child.props.children !== "string") return <pre>{children}</pre>;
  if (child.props.className?.toLowerCase() === "language-mermaid") return <MermaidBlock text={child.props.children} />;
  return <CodeBlock text={child.props.children} language={child.props.className?.replace(/^language-/, "") || ""} collapsible={collapsible} />;
}

const conversationMarkdownComponents: Components = { ...markdownComponents, pre: MarkdownCode };
const expandedMarkdownComponents: Components = { ...markdownComponents, pre: ({ children }) => <MarkdownCode collapsible={false}>{children}</MarkdownCode> };

export const MarkdownContent = forwardRef<HTMLDivElement, { text: string; className?: string; style?: CSSProperties; codeBlocks?: boolean; collapseCode?: boolean }>(function MarkdownContent({ text, className, style, codeBlocks = false, collapseCode = true }, ref) {
  const scope = useContext(FileLinkContext);
  const threadId = scope?.threadId || "";
  const messageId = scope?.messageId || "";
  const conversation = scope?.conversation || "";
  const content = useMemo(() => {
    const urlTransform = (url: string, key: string) => {
      if (/^\/(?:\?|api\/|html-view\/)/.test(url)) return withAccessToken(defaultUrlTransform(url));
      if (key !== "href" || !threadId || /^(?:https?:|mailto:|tel:|#|\/\/|\/api\/)/i.test(url)) return defaultUrlTransform(url);
      if (/^(?!file:|[a-z]:[\\/])[a-z][a-z0-9+.-]*:/i.test(url)) return defaultUrlTransform(url);
      const query = new URLSearchParams({ threadId, messageId, href: url });
      return withAccessToken("/api/session/file?" + query + conversation);
    };
    return <ReactMarkdown urlTransform={urlTransform} remarkPlugins={[remarkGfm]}
      components={codeBlocks ? collapseCode ? conversationMarkdownComponents : expandedMarkdownComponents : markdownComponents}>{text}</ReactMarkdown>;
  }, [text, codeBlocks, collapseCode, threadId, messageId, conversation]);
  return <div ref={ref} className={className} style={style}>{content}</div>;
});

export function CollapsedMarkdown({ text, lines = 2, characterLimit }: { text: string; lines?: number; characterLimit?: number }) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const collapsedStyle = { "--clamp-lines": String(lines) } as CSSProperties;
  // Stop at the first hidden code point instead of copying an entire long message.
  const cutoff = useMemo(() => {
    if (characterLimit === undefined) return -1;
    let count = 0, offset = 0;
    for (const character of text) {
      if (character !== "\n" && character !== "\r" && ++count > characterLimit) return offset;
      offset += character.length;
    }
    return -1;
  }, [text, characterLimit]);
  const characterOverflow = cutoff >= 0;
  const preview = characterOverflow ? text.slice(0, cutoff) + "…" : text;

  useLayoutEffect(() => {
    const element = contentRef.current;
    if (!element || expanded || characterLimit !== undefined) return;
    setOverflowing(element.scrollHeight > element.clientHeight + 1);
  }, [expanded, lines, text, characterLimit]);

  return (
    <div>
      <MarkdownContent
        ref={contentRef}
        text={characterLimit !== undefined && !expanded ? preview : text}
        codeBlocks={characterLimit !== undefined && (!characterOverflow || expanded)}
        collapseCode={false}
        className={expanded || characterLimit !== undefined ? styles.content : `${styles.content} ${styles.clamp}`}
        style={expanded || characterLimit !== undefined ? undefined : collapsedStyle}
      />
      {(characterLimit !== undefined ? characterOverflow : overflowing) ? (
        <button type="button" className={styles.expand} aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
          {expanded ? "收起" : characterLimit !== undefined ? "展开" : "显示更多"}
        </button>
      ) : null}
    </div>
  );
}

function ImageGallery({ blocks, submissionId, offset }: { blocks: ImageBlock[]; submissionId?: string; offset: number }) {
  return (
    <div className={styles.imageGallery}>
      {blocks.map((block, index) => (
        <RenderedImage
          key={submissionId ? offset + index : block.id}
          submissionId={submissionId}
          imageIndex={offset + index}
          source={block.source}
          alt={block.alt || block.file?.name || "对话图片"}
          width={block.width || block.file?.width}
          height={block.height || block.file?.height}
        />
      ))}
    </div>
  );
}

function Video({ source }: { source: string }) {
  const [poster, setPoster] = useState<string>();
  useLayoutEffect(() => {
    let active = true;
    void readCachedRecord<string>(["poster", source]).then(value => { if (active) setPoster(value); });
    return () => { active = false; };
  }, [source]);
  return <video className={styles.video} controls preload="none" poster={poster} src={withAccessToken(source)}
    onLoadedData={({ currentTarget: video }) => {
      if (poster || !video.videoWidth || !source.startsWith("/api/media/")) return;
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 320 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = canvas.toDataURL("image/webp", 0.65);
      setPoster(image);
      void openConversationCache().then(db => db.transaction("metadata", "readwrite")
        .objectStore("metadata").put(image, ["poster", source])).catch(() => {});
    }} />;
}

function Block({ block }: { block: Exclude<ContentBlock, ImageBlock> }) {
  if (block.type === "markdown") {
    return <MarkdownContent text={block.text} codeBlocks />;
  }
  if (block.type === "options") {
    return <div className={styles.options}>{block.options.map((option) => <div key={option}>{option}</div>)}</div>;
  }
  if (block.type === "audio") return <audio className={styles.audio} controls preload="none" src={withAccessToken(block.source)} />;
  if (block.type === "video") return <Video key={block.source} source={block.source} />;

  const name = fileLabel(block) || "附件";
  const preview = block.file?.htmlPreview;
  const readStatus = block.file?.readStatus === "ready"
    ? "已读取"
    : block.file?.readStatus === "native"
      ? "原生附件"
      : block.file?.readStatus === "unsupported"
        ? "暂未解析"
        : "";
  return (
    <div className={styles.file}>
      <FileText aria-hidden="true" />
      <span>{name}
        {preview && ("error" in preview ? <small className={styles.previewError}>{preview.error}</small>
          : Date.parse(preview.expiresAt) <= Date.now() ? <small> · 公网预览已过期</small>
          : preview.url.startsWith("https://") && <a className={styles.htmlPreview} href={preview.url} target="_blank" rel="noopener noreferrer">
            公网查看 · {new Date(preview.expiresAt).toLocaleString("zh-CN", { month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit", hour12:false })} 到期
          </a>)}
      </span>
      {readStatus ? <small className={styles.fileStatus} title={block.file?.readError || readStatus}>{readStatus}</small> : null}
      <a href={withAccessToken(block.source, { download: "1" })} aria-label={`下载 ${name}`} title={`下载 ${name}`}>
        <Download aria-hidden="true" />
      </a>
    </div>
  );
}

export function ContentRenderer({ message, threadId = "" }: { message: SessionMessage; threadId?: string }) {
  // Status and attribution updates must not re-render unchanged message bodies.
  return <MessageBody threadId={threadId} conversation={conversationQuery(currentConversationId(threadId))}
    id={message.id} role={message.role} blocks={message.blocks} text={message.text} submissionId={message.queueSubmissionId || message.submissionId} />;
}

const MessageBody = memo(function MessageBody({ threadId, conversation, id, role, blocks: originalBlocks, text, submissionId }:
  Pick<SessionMessage, "id" | "role" | "blocks" | "text" | "submissionId"> & { threadId: string; conversation: string }) {
  const linkContext = useMemo(() => ({ threadId, messageId: id, conversation }), [threadId, id, conversation]);
  // Assistant ::file deliveries and cached messages can carry images as file blocks.
  const blocks: ContentBlock[] = originalBlocks?.length ? originalBlocks.map((block): ContentBlock =>
    block.type === "file" && block.file?.mimeType?.startsWith("image/")
      ? { ...block, type: "image", alt: fileLabel(block) }
      : block
  ) : [{ id: `${id}-text`, type: "markdown", text }];
  const content = [];
  // One budget for the user's complete text, even when native input splits it
  // into multiple text blocks. Media stays outside the collapsible text.
  const userText = role === "user" ? blocks.filter((block) => block.type === "markdown").map((block) => block.text).join("\n") : "";
  const quotedReply = userText.match(/^(> 引用 [^\n]*\n(?:> [^\n]*(?:\n|$))*)\n([\s\S]*)$/u);
  let renderedUserText = false;
  let imageOffset = 0;
  for (let index = 0; index < blocks.length;) {
    const block = blocks[index];
    if (role === "user" && block.type === "markdown") {
      if (!renderedUserText) {
        if (quotedReply) content.push(<CollapsedMarkdown key="quote" text={quotedReply[1]} characterLimit={300} />);
        content.push(<CollapsedMarkdown key="text" text={quotedReply?.[2] ?? userText} characterLimit={500} />);
      }
      renderedUserText = true;
      index += 1;
      continue;
    }
    if (block.type !== "image") {
      content.push(<Block key={block.id} block={block} />);
      index += 1;
      continue;
    }

    const images: ImageBlock[] = [];
    while (index < blocks.length && blocks[index].type === "image") {
      images.push(blocks[index] as ImageBlock);
      index += 1;
    }
    content.push(<ImageGallery key={`gallery-${role === 'user' && submissionId ? imageOffset : images[0].id}`} blocks={images} submissionId={role === "user" ? submissionId : undefined} offset={imageOffset} />);
    imageOffset += images.length;
  }
  return <FileLinkContext.Provider value={linkContext}><div className={styles.content}>{content}</div></FileLinkContext.Provider>;
});
