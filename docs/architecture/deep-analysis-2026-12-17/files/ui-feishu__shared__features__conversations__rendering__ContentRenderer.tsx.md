# ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx

- 行数：213
- 概括：导出 MarkdownContent、CollapsedMarkdown、ContentRenderer

## 依赖

- `../../../../../windows/server/conversations/content-preview.mjs`
- `../../../components/CodeBlock`
- `../../../components/MermaidBlock`
- `../../../shared/api/conversationScope`
- `../../../shared/api/http`
- `../data/conversationSnapshot`
- `../model/types`
- `./ContentRenderer.module.css`
- `./RenderedImage`
- `lucide-react`
- `react`
- `react-markdown`
- `remark-gfm`

## 导出

- `const MarkdownContent` = forwardRef<HTMLDivElement, { text: string; className?: string; style?: CSSProperties; co
- `function CollapsedMarkdown` ({ text, lines = 2, characterLimit }: { text: string; lines?: number; characterLimit?: num
- `function ContentRenderer` ({ message, threadId = "" }: { message: SessionMessage; threadId?: string }) {

## 内部/顶层函数

- `MarkdownCode`
- `ImageGallery`
- `Video`
- `Block`

## 接口路径

- `/api/media/`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
