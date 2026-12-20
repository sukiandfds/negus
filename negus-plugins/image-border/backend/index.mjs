import { createCanvas, loadImage } from '@napi-rs/canvas';
import { renderBorderedImage } from '../shared/border.mjs';

export async function borderOutput(inputBuffer, options = {}, name = 'photo') {
  const image = await loadImage(inputBuffer).catch(() => {
    throw Object.assign(new Error('图片读取失败，请换一张图片重试。'), { imageBorderError: true });
  });
  const { blob, ...output } = await renderBorderedImage(image, { ...options, name }, createCanvas);
  return { ...output, bytes: Buffer.from(await blob.arrayBuffer()) };
}
