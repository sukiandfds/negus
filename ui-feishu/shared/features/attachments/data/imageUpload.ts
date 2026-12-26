export const isImageFile = (file: File) => file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif|bmp|heic|heif|svg)$/iu.test(file.name);

async function encode(file: File, signal: AbortSignal) {
  signal.throwIfAborted();
  const header = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const signature = String.fromCharCode(...header);
  const webp = signature.startsWith("RIFF") && signature.slice(8, 12) === "WEBP";
  const name = file.name.replace(/\.[^.]+$/u, "").slice(0, 80) + ".preview.webp";
  if (webp) return new File([file], name, { type: "image/webp" });
  if (signature.startsWith("GIF") || (signature.startsWith("\x89PNG") && new TextDecoder("latin1").decode(await file.slice(0, 65536).arrayBuffer()).includes("acTL"))) {
    throw new Error("动图请先转换为动态 WebP 再发送，以保留动画");
  }
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    signal.throwIfAborted();
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("图片画布不可用");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const native = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", 0.95)).catch(() => null);
    signal.throwIfAborted();
    const bytes = native?.type === "image/webp" ? native : await (await import("@jsquash/webp/encode.js")).default(
      context.getImageData(0, 0, canvas.width, canvas.height), { quality: 95 });
    return new File([bytes], name, { type: "image/webp" });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error("图片转换失败，请重新选择图片或先另存为 WebP");
  } finally {
    URL.revokeObjectURL(url);
  }
}

let pending = Promise.resolve();
export function prepareImage(file: File, signal: AbortSignal) {
  // A browser decoder may never settle. Release the serial queue on cancellation.
  const result = pending.then(async () => {
    signal.throwIfAborted();
    let cancel!: () => void;
    const stopped = new Promise<never>((_, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
    });
    try {
      return await Promise.race([encode(file, signal), stopped]);
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  });
  pending = result.then(() => {}, () => {});
  return result;
}
