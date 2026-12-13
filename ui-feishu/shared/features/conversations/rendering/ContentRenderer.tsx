import { fileLabel } from "../../../../../windows/server/conversations/content-preview.mjs";
import { RenderedImage } from "./RenderedImage";
export { RenderedImage } from "./RenderedImage";
import { createContext, useContext, Children, isValidElement, forwardRef, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Download, FileText } from "lucide-react";
import ReactMarkdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ContentBlock, ImageBlock, SessionMessage } from "../model/types";
import { withAccessToken } from "../../../shared/api/http";
import styles from "./ContentRenderer.module.css";
import { CodeBlock } from "../../../components/CodeBlock";
import { MermaidBlock } from "../../../components/MermaidBlock";

import { conversationQuery, currentConversationId } from "../../../shared/api/conversationScope";

const FileLinkContext = createContext<{ threadId: string; messageId: string } | null>(null);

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
  const conversation = conversationQuery(currentConversationId(threadId));
  const content = useMemo(() => {
    const urlTransform = (url: string, key: string) => {
      if (url.startsWith("/?thread=")) return defaultUrlTransform(url);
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
  const single = blocks.length === 1;
  return (
    <div className={`${styles.imageGallery} ${single ? styles.imageGallerySingle : ""}`}>
      {blocks.map((block, index) => (
        <RenderedImage
          key={block.id}
          submissionId={submissionId}
          imageIndex={offset + index}
          source={block.source}
          alt={block.alt || block.file?.name || "对话图片"}
          width={block.width || block.file?.width}
          height={block.height || block.file?.height}
          layout={single ? "single" : "gallery"}
        />
      ))}
    </div>
  );
}

function Block({ block }: { block: Exclude<ContentBlock, ImageBlock> }) {
  if (block.type === "markdown") {
    return <MarkdownContent text={block.text} codeBlocks />;
  }
  if (block.type === "options") {
    return <div className={styles.options}>{block.options.map((option) => <div key={option}>{option}</div>)}</div>;
  }
  if (block.type === "audio") return <audio className={styles.audio} controls preload="metadata" src={withAccessToken(block.source)} />;
  if (block.type === "video") return <video className={styles.video} controls preload="metadata" src={withAccessToken(block.source)} />;

  const name = fileLabel(block) || "附件";
  const readStatus = block.file?.readStatus === "ready"
    ? "已读取"
    : block.file?.readStatus === "native"
      ? "原生附件"
      : block.file?.readStatus === "unsupported"
        ? "暂未解析"
        : "";
  return (
    <div className={styles.file}>
      {block.file?.mimeType.startsWith("image/") ? (
        <RenderedImage source={block.source} alt={name} width={block.file.width} height={block.file.height} />
      ) : <FileText aria-hidden="true" />}
      <span>{name}</span>
      {readStatus ? <small className={styles.fileStatus} title={block.file?.readError || readStatus}>{readStatus}</small> : null}
      <a href={withAccessToken(block.source, block.file?.mimeType.startsWith("image/") ? { preview: "display", save: "1" } : { download: "1" })} aria-label={`下载 ${name}`} title={`下载 ${name}`}>
        <Download aria-hidden="true" />
      </a>
    </div>
  );
}

export function ContentRenderer({ message, threadId = "" }: { message: SessionMessage; threadId?: string }) {
  const linkContext = useMemo(() => ({ threadId, messageId: message.id }), [threadId, message.id]);
  const blocks = message.blocks?.length
    ? message.blocks
    : [{ id: `${message.id}-text`, type: "markdown" as const, text: message.text }];
  const content = [];
  // One budget for the user's complete text, even when native input splits it
  // into multiple text blocks. Media stays outside the collapsible text.
  const userText = message.role === "user" ? blocks.filter((block) => block.type === "markdown").map((block) => block.text).join("\n") : "";
  const quotedReply = userText.match(/^(> 引用 [^\n]*\n(?:> [^\n]*(?:\n|$))*)\n([\s\S]*)$/u);
  let renderedUserText = false;
  let imageOffset = 0;
  for (let index = 0; index < blocks.length;) {
    const block = blocks[index];
    if (message.role === "user" && block.type === "markdown") {
      if (!renderedUserText) {
        if (quotedReply) content.push(<CollapsedMarkdown key={`${message.id}-quote`} text={quotedReply[1]} characterLimit={300} />);
        content.push(<CollapsedMarkdown key={`${message.id}-text`} text={quotedReply?.[2] ?? userText} characterLimit={500} />);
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
    content.push(<ImageGallery key={`gallery-${images[0].id}`} blocks={images} submissionId={message.role === "user" ? message.submissionId : undefined} offset={imageOffset} />);
    imageOffset += images.length;
  }
  return <FileLinkContext.Provider value={linkContext}><div className={styles.content}>{content}</div></FileLinkContext.Provider>;
}
