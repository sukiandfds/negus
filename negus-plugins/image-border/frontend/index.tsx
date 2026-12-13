import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { ArrowLeft, Download, ImagePlus, LoaderCircle, Upload } from 'lucide-react';
import { borderDefaults, DEFAULT_SIZE, MAX_OUTPUT_PIXELS, originalOutputSize, renderBorderedImage } from '../shared/border.mjs';
import styles from './BorderToolPage.module.css';

type OutputFormat = 'jpeg' | 'png';
type DownloadKind = 'default' | 'original';
type SelectedImage = {
  file: File;
  width: number;
  height: number;
  element: HTMLImageElement;
};

const formatSize = (bytes: number) => bytes < 1024 * 1024
  ? `${Math.max(1, Math.round(bytes / 1024))} KB`
  : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function BorderToolPage({ onBack, recordUse }: { onBack: () => void; recordUse: (action: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const loadId = useRef(0);
  const activeUrl = useRef('');
  const pendingUrl = useRef('');
  const [image, setImage] = useState<SelectedImage | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState<DownloadKind | ''>('');
  const [format, setFormat] = useState<OutputFormat>(borderDefaults.format);
  const [quality, setQuality] = useState(borderDefaults.quality);
  const [optimize, setOptimize] = useState(borderDefaults.optimize);
  const [highDetailReduction, setHighDetailReduction] = useState(borderDefaults.high);
  const [midDetailReduction, setMidDetailReduction] = useState(borderDefaults.midHigh);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const cancelPending = () => {
    if (pendingUrl.current) URL.revokeObjectURL(pendingUrl.current);
    pendingUrl.current = '';
  };

  useEffect(() => () => {
    loadId.current += 1;
    cancelPending();
    if (activeUrl.current) URL.revokeObjectURL(activeUrl.current);
  }, []);

  const chooseFile = (file?: File) => {
    const id = ++loadId.current;
    cancelPending();
    if (!file) {
      setLoading(false);
      return;
    }
    if (!file.type.startsWith('image/')) {
      setLoading(false);
      setError('请选择图片文件。');
      return;
    }

    setLoading(true);
    setError('');
    setNotice('');
    const url = URL.createObjectURL(file);
    pendingUrl.current = url;
    const element = new Image();
    element.decoding = 'async';
    element.onload = () => {
      if (id !== loadId.current) {
        if (pendingUrl.current === url) cancelPending();
        return;
      }
      pendingUrl.current = '';
      if (activeUrl.current) URL.revokeObjectURL(activeUrl.current);
      activeUrl.current = url;
      setPreviewUrl('');
      setImage({ file, width: element.naturalWidth, height: element.naturalHeight, element });
    };
    element.onerror = () => {
      if (id !== loadId.current) return;
      cancelPending();
      setLoading(false);
      setError('图片读取失败，请换一张图片重试。');
    };
    element.src = url;
  };

  useEffect(() => {
    if (!image) return;
    setLoading(true);
    let cancelled = false;
    let url = '';
    const timer = window.setTimeout(async () => {
      try {
        const preview = await renderBorderedImage(image.element, {
          size: 'preview', optimize, high: highDetailReduction, midHigh: midDetailReduction,
        });
        if (cancelled) return;
        url = URL.createObjectURL(preview.blob);
        setPreviewUrl(url);
        setError('');
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : '图片处理失败，请换一张图片重试。');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [image, optimize, highDetailReduction, midDetailReduction]);

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    chooseFile(event.target.files?.[0]);
    event.target.value = '';
  };

  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    chooseFile(event.dataTransfer.files?.[0]);
  };

  const download = async (kind: DownloadKind) => {
    if (!image || downloading) return;
    setDownloading(kind);
    setError('');
    setNotice('');
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    try {
      const output = await renderBorderedImage(image.element, {
        name: image.file.name, size: kind, format, quality, optimize, high: highDetailReduction, midHigh: midDetailReduction,
      });
      downloadBlob(output.blob, output.name);
      recordUse(kind === 'original' ? 'image_border_original' : 'image_border');
      const result = `已生成 ${format === 'png' ? 'PNG' : 'JPEG'}（${formatSize(output.blob.size)}）并开始下载。`;
      setNotice(kind === 'original' && output.compressed ? `原始分辨率成品超过安全范围，已压缩后下载。${result}` : result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '图片生成失败，请重试。');
    } finally {
      setDownloading('');
    }
  };

  const sourcePixels = image ? image.width * image.height : 0;
  const originalPlan = image ? originalOutputSize(image.width, image.height) : null;
  const largeSource = sourcePixels > MAX_OUTPUT_PIXELS;
  const ratio = image ? `${(image.width / image.height).toFixed(2)} : 1` : '';
  const changeOptimize = (enabled: boolean) => {
    setOptimize(enabled);
    setNotice('');
  };

  return <section className={styles.page} aria-labelledby="border-tool-title">
    <header className={styles.header}>
      <button className="icon-button" type="button" aria-label="返回消息" title="返回消息" onClick={onBack}><ArrowLeft size={18} /></button>
      <div><h1 id="border-tool-title">增加边框</h1><p>居中裁剪为 2:3，添加白边并旋转 180°，用于米家口袋打印机 Pro。</p></div>
    </header>

    <div className={styles.workspace}>
      <section className={styles.card} aria-labelledby="border-preview-title">
        <div className={styles.cardHeading}><h2 id="border-preview-title">成品预览</h2>{image ? <button type="button" className={styles.textButton} onClick={() => input.current?.click()}>更换图片</button> : null}</div>
        <input ref={input} hidden type="file" accept="image/*" onChange={choose} />
        {image && previewUrl
          ? <div
            className={`${styles.preview} ${dragging ? styles.dragging : ''}`}
            aria-busy={loading}
            onDragOver={event => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={drop}
          >
            <img src={previewUrl} alt="增加白边并旋转后的成品预览" />
            {loading ? <span className={styles.previewStatus}><LoaderCircle className={styles.spinning} size={17} />正在生成新预览…</span> : null}
          </div>
          : <div
            className={`${styles.dropzone} ${dragging ? styles.dragging : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => input.current?.click()}
            onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') input.current?.click(); }}
            onDragOver={event => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={drop}
          >
            {loading ? <LoaderCircle className={styles.spinning} size={34} /> : <ImagePlus size={34} />}
            <strong>{loading ? '正在生成预览…' : '选择或拖入一张图片'}</strong>
            <span>自动居中裁剪为 2:3，照片、桌面和手机均可直接选择</span>
          </div>}
        {!image ? <button type="button" className={styles.uploadButton} onClick={() => input.current?.click()}><Upload size={16} />上传图片</button> : null}
        {image ? <dl className={styles.meta}>
          <div><dt>文件名</dt><dd title={image.file.name}>{image.file.name}</dd></div>
          <div><dt>原图分辨率</dt><dd>{image.width} × {image.height}</dd></div>
          <div><dt>原图大小</dt><dd>{formatSize(image.file.size)}</dd></div>
          <div><dt>原图比例</dt><dd>{ratio}</dd></div>
        </dl> : null}
      </section>

      <section className={styles.card} aria-labelledby="border-output-title">
        <div className={styles.cardHeading}><h2 id="border-output-title">下载设置</h2><span className={styles.badge}>sRGB</span></div>
        <div className={styles.setting}>
          <label htmlFor="border-format">文件格式</label>
          <select id="border-format" value={format} onChange={event => { setFormat(event.target.value as OutputFormat); setNotice(''); }}>
            <option value="jpeg">JPEG（推荐打印）</option>
            <option value="png">PNG（无损）</option>
          </select>
        </div>
        <div className={styles.setting}>
          <label htmlFor="border-quality">JPEG 质量 <strong>{quality}%</strong></label>
          <input id="border-quality" type="range" min="60" max="100" step="1" value={quality} disabled={format !== 'jpeg'} onChange={event => { setQuality(Number(event.target.value)); setNotice(''); }} />
        </div>
        <label className={styles.toggle}>
          <input type="checkbox" checked={optimize} onChange={event => changeOptimize(event.target.checked)} />
          <span><strong>打印色彩优化</strong><small>轻微对比度、肤色提亮、R 通道降低 5% 和暖色降饱和</small></span>
        </label>
        <details className={styles.details}>
          <summary>细节柔化<span>高频 {highDetailReduction}% · 中高频 {midDetailReduction}%</span></summary>
          <div className={styles.detailBody}>
            <div className={styles.setting}>
              <label htmlFor="high-detail">高频细节柔化 <strong>{highDetailReduction}%</strong></label>
              <input id="high-detail" type="range" min="0" max="100" step="5" value={highDetailReduction} onChange={event => { setHighDetailReduction(Number(event.target.value)); setNotice(''); }} />
            </div>
            <div className={styles.setting}>
              <label htmlFor="mid-detail">中高频细节柔化 <strong>{midDetailReduction}%</strong></label>
              <input id="mid-detail" type="range" min="0" max="100" step="5" value={midDetailReduction} onChange={event => { setMidDetailReduction(Number(event.target.value)); setNotice(''); }} />
            </div>
            <p>降低打印机降采样后产生的过度锐利感；设为 0 可关闭对应处理。</p>
          </div>
        </details>
        <p className={styles.outputSummary}>默认成品：<strong>{DEFAULT_SIZE.width} × {DEFAULT_SIZE.height}</strong><br />照片区域保持 2:3，左右白边等宽、下方白边较宽、上方无额外白边。</p>
        {largeSource || originalPlan?.compressed ? <p className={styles.warning}>
          {largeSource ? `原图约 ${(sourcePixels / 1_000_000).toFixed(1)} MP，超过普通手机 4096 × 3072 的安全范围。` : ''}
          {originalPlan?.compressed ? `原始分辨率成品将压缩至约 ${originalPlan.width} × ${originalPlan.height}。` : '裁剪后成品已在安全范围内。'}
        </p> : null}
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
        <div className={styles.downloads}>
          <button type="button" className={styles.primaryButton} disabled={!image || Boolean(downloading)} onClick={() => void download('default')}>
            {downloading === 'default' ? <LoaderCircle className={styles.spinning} size={17} /> : <Download size={17} />}
            {downloading === 'default' ? '正在生成…' : `下载默认尺寸 ${DEFAULT_SIZE.width} × ${DEFAULT_SIZE.height}`}
          </button>
          <button type="button" className={styles.downloadButton} disabled={!image || Boolean(downloading)} onClick={() => void download('original')}>
            {downloading === 'original' ? <LoaderCircle className={styles.spinning} size={17} /> : <Download size={17} />}
            {downloading === 'original' ? '正在生成…' : originalPlan?.compressed
              ? `下载原始分辨率（压缩至 ${originalPlan.width} × ${originalPlan.height}）`
              : `下载原始分辨率 ${originalPlan ? `${originalPlan.width} × ${originalPlan.height}` : ''}`}
          </button>
        </div>
        <p className={styles.footnote}>不包含实体相纸自带的 14mm 白边。</p>
      </section>
    </div>
  </section>;
}
