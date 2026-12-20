export const DEFAULT_SIZE = { width: 1040, height: 1581 };
const PREVIEW_SIZE = { width: 640, height: 973 };
export const borderDefaults = { format: 'jpeg', quality: 100, previewQuality: 82, optimize: true, high: 30, midHigh: 15 };
export const MAX_OUTPUT_PIXELS = 4096 * 3072;
function borderFilename(name, { width, height }, format) {
  const base = name.replace(/\.[^.]+$/, '') || 'photo';
  return `${base}-白边-${width}x${height}.${format === 'png' ? 'png' : 'jpg'}`;
}
const PHOTO_WIDTH_RATIO = 0.9;

const centeredCrop = (width, height) => {
  if (width / height > 2 / 3) {
    const cropWidth = height * 2 / 3;
    return { x: (width - cropWidth) / 2, y: 0, width: cropWidth, height };
  }
  const cropHeight = width * 3 / 2;
  return { x: 0, y: (height - cropHeight) / 2, width, height: cropHeight };
};

export const originalOutputSize = (width, height) => {
  const crop = centeredCrop(width, height);
  let outputWidth = Math.max(1, Math.round(crop.width / PHOTO_WIDTH_RATIO));
  let outputHeight = Math.max(1, Math.round(outputWidth * 76 / 50));
  const nominalPixels = outputWidth * outputHeight;
  if (nominalPixels <= MAX_OUTPUT_PIXELS) return { width: outputWidth, height: outputHeight, compressed: false };
  const scale = Math.sqrt(MAX_OUTPUT_PIXELS / nominalPixels);
  outputWidth = Math.floor(outputWidth * scale);
  outputHeight = Math.floor(outputWidth * 76 / 50);
  return { width: outputWidth, height: outputHeight, compressed: true };
};

function borderLayout(width, height, size = DEFAULT_SIZE) {
  const photoWidth = Math.round(size.width * PHOTO_WIDTH_RATIO);
  const photoHeight = Math.round(photoWidth * 3 / 2);
  return { crop: centeredCrop(width, height), photoWidth, photoHeight,
    photoX: (size.width - photoWidth) / 2, photoY: size.height - photoHeight };
}

const contrast = Array.from({ length: 256 }, (_, value) => Math.max(0, Math.min(255, 128 + (value - 128) * 1.03)));

function applyPrintProfile(data) {
  for (let index = 0; index < data.length; index += 4) {
    const r = contrast[data[index]];
    const g = contrast[data[index + 1]];
    const b = contrast[data[index + 2]];
    const red = r / 255;
    const green = g / 255;
    const blue = b / 255;
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const delta = max - min;
    const lightness = (max + min) / 2;
    let saturation = 0;
    let hue = 0;

    if (delta > 0) {
      saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
      if (max === red) hue = ((green - blue) / delta + (green < blue ? 6 : 0)) * 60;
      else if (max === green) hue = ((blue - red) / delta + 2) * 60;
      else hue = ((red - green) / delta + 4) * 60;
    }

    const skin = hue >= 15 && hue <= 45 ? 0.03 : (hue >= 345 || hue <= 15) || (hue > 45 && hue <= 70) ? 0.02 : 0;
    if (skin && saturation > 0.06 && lightness > 0.06 && lightness < 0.97) {
      const nextSaturation = saturation * 0.96;
      const nextLightness = Math.min(1, lightness + skin);
      const chroma = (1 - Math.abs(2 * nextLightness - 1)) * nextSaturation;
      const section = hue / 60;
      const second = chroma * (1 - Math.abs(section % 2 - 1));
      // Warm tones selected above only span sections 5, 0 and 1.
      const nextRed = section >= 1 && section < 2 ? second : chroma;
      const nextGreen = section < 1 ? second : section < 2 ? chroma : 0;
      const nextBlue = section >= 5 ? second : 0;
      const match = nextLightness - chroma / 2;
      data[index] = Math.round((nextRed + match) * 255 * 0.95);
      data[index + 1] = Math.round((nextGreen + match) * 255);
      data[index + 2] = Math.round((nextBlue + match) * 255);
    } else {
      data[index] = Math.round(r * 0.95);
      data[index + 1] = g;
      data[index + 2] = b;
    }
  }
}

function boxBlur(source, width, height, radius, horizontal, result) {
  const diameter = radius * 2 + 1;
  const clamp = (value, maximum) => Math.max(0, Math.min(maximum, value));

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let sum = 0;
    for (let x = -radius; x <= radius; x += 1) sum += source[row + clamp(x, width - 1)];
    for (let x = 0; x < width; x += 1) {
      horizontal[row + x] = Math.round(sum / diameter);
      sum += source[row + clamp(x + radius + 1, width - 1)] - source[row + clamp(x - radius, width - 1)];
    }
  }
  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let y = -radius; y <= radius; y += 1) sum += horizontal[clamp(y, height - 1) * width + x];
    for (let y = 0; y < height; y += 1) {
      result[y * width + x] = Math.round(sum / diameter);
      sum += horizontal[clamp(y + radius + 1, height - 1) * width + x] - horizontal[clamp(y - radius, height - 1) * width + x];
    }
  }
}

// Work on one RGBA buffer. Reuse the four grayscale planes across channels and radii.
function processPhoto(data, width, height, { optimize, high, midHigh }) {
  if (optimize) applyPrintProfile(data);
  if (high <= 0 && midHigh <= 0) return;
  const scale = Math.max(1, width / (DEFAULT_SIZE.width * PHOTO_WIDTH_RATIO));
  const smallRadius = Math.max(1, Math.round(scale * 0.8));
  const largeRadius = Math.max(smallRadius + 1, Math.round(scale * 2.4));
  const highStrength = high / 100;
  const midStrength = midHigh / 100;

  const plane = new Uint8ClampedArray(width * height);
  const horizontal = new Uint8ClampedArray(plane.length);
  const small = new Uint8ClampedArray(plane.length);
  const large = midHigh > 0 ? new Uint8ClampedArray(plane.length) : small;
  for (let channel = 0; channel < 3; channel += 1) {
    for (let pixel = 0; pixel < plane.length; pixel += 1) plane[pixel] = data[pixel * 4 + channel];
    boxBlur(plane, width, height, smallRadius, horizontal, small);
    if (midHigh > 0) boxBlur(plane, width, height, largeRadius, horizontal, large);
    for (let pixel = 0; pixel < plane.length; pixel += 1) {
      const highDetail = plane[pixel] - small[pixel];
      const midDetail = small[pixel] - large[pixel];
      data[pixel * 4 + channel] = Math.round(plane[pixel] - highDetail * highStrength - midDetail * midStrength);
    }
  }
}

function browserCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export async function renderBorderedImage(image, options = {}, createCanvas = browserCanvas) {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height) throw new Error('图片读取失败，请换一张图片重试。');
  const { size = 'default', format = borderDefaults.format,
    quality = size === 'preview' ? borderDefaults.previewQuality : borderDefaults.quality,
    optimize = borderDefaults.optimize, high = borderDefaults.high, midHigh = borderDefaults.midHigh } = options;
  if (!['default', 'original', 'preview'].includes(size) || !['jpeg','png'].includes(format)
    || !Number.isInteger(quality) || quality < 60 || quality > 100 || typeof optimize !== 'boolean'
    || ![high, midHigh].every(value => Number.isInteger(value) && value >= 0 && value <= 100))
    throw new Error('边框处理参数无效');

  const output = size === 'original' ? originalOutputSize(width, height) : size === 'preview' ? PREVIEW_SIZE : DEFAULT_SIZE;
  const canvas = createCanvas(output.width, output.height);
  const context = canvas.getContext('2d', { alpha: false, colorSpace: 'srgb' });
  if (!context) throw new Error('当前浏览器无法创建图片画布。');

  const { crop, photoWidth, photoHeight, photoX, photoY } = borderLayout(width, height, output);
  const photo = createCanvas(photoWidth, photoHeight);
  const photoContext = photo.getContext('2d', { alpha: false, colorSpace: 'srgb' });
  if (!photoContext) throw new Error('当前浏览器无法处理图片。');
  photoContext.imageSmoothingEnabled = true;
  photoContext.imageSmoothingQuality = 'high';
  photoContext.fillStyle = '#fff';
  photoContext.fillRect(0, 0, photo.width, photo.height);
  photoContext.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, photo.width, photo.height);
  if (optimize || high || midHigh) {
    const pixels = photoContext.getImageData(0, 0, photoWidth, photoHeight);
    processPhoto(pixels.data, photoWidth, photoHeight, { optimize, high, midHigh });
    photoContext.putImageData(pixels, 0, 0);
  }

  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.setTransform(-1, 0, 0, -1, canvas.width, canvas.height);
  context.drawImage(photo, photoX, photoY);

  const mimeType = 'image/' + format;
  const blob = await new Promise(resolve =>
    canvas.toBlob(resolve, mimeType, format === 'jpeg' ? quality / 100 : undefined));
  if (!blob || blob.type !== mimeType) throw new Error('图片编码失败，请重试。');
  return {
    blob, mimeType,
    width: output.width, height: output.height, compressed: !!output.compressed,
    source: { width, height }, name: borderFilename(options.name || 'photo', output, format),
  };
}
