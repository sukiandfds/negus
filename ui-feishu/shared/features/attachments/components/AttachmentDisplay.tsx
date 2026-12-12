import { Download, FileText } from "lucide-react";
import { RenderedImage } from "../../conversations/rendering/ContentRenderer";
import type { MediaFile } from "../../../shared/model/media";
import { withAccessToken } from "../../../shared/api/http";
import styles from "./AttachmentDisplay.module.css";

export function AttachmentDisplay({ files }: { files: MediaFile[] }) {
  if (!files.length) return null;
  return (
    <div className={styles.attachments}>
      {files.map((file) => {
        if (file.mimeType.startsWith("image/")) {
          return <RenderedImage key={file.id} source={file.url} alt={file.name} />;
        }
        if (file.mimeType.startsWith("audio/")) return <audio className={styles.audio} controls preload="metadata" src={withAccessToken(file.url)} key={file.id} />;
        if (file.mimeType.startsWith("video/")) return <video className={styles.video} controls preload="metadata" src={withAccessToken(file.url)} key={file.id} />;
        return (
          <div className={styles.file} key={file.id}>
            <FileText aria-hidden="true" />
            <span>{file.name}</span>
            <a href={withAccessToken(file.url, { download: "1" })} aria-label={`下载 ${file.name}`} title={`下载 ${file.name}`}><Download aria-hidden="true" /></a>
          </div>
        );
      })}
    </div>
  );
}
