function clamp(value) {
  if (value < 0) return 0;
  if (value > 255) return 255;
  return value;
}

// Unsharp mask. amount is 0–100. Returns a PNG data URL.
export function sharpenImage(image, amount) {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0, width, height);
  if (amount <= 0) return canvas.toDataURL('image/png');

  const blurCanvas = document.createElement('canvas');
  blurCanvas.width = width;
  blurCanvas.height = height;
  const blurContext = blurCanvas.getContext('2d');
  blurContext.filter = 'blur(1px)';
  blurContext.drawImage(image, 0, 0, width, height);

  const source = context.getImageData(0, 0, width, height);
  const blurred = blurContext.getImageData(0, 0, width, height);
  const strength = (amount / 100) * 1.4;
  const pixels = source.data;
  const soft = blurred.data;
  for (let index = 0; index < pixels.length; index += 4) {
    pixels[index] = clamp(pixels[index] + (pixels[index] - soft[index]) * strength);
    pixels[index + 1] = clamp(pixels[index + 1] + (pixels[index + 1] - soft[index + 1]) * strength);
    pixels[index + 2] = clamp(pixels[index + 2] + (pixels[index + 2] - soft[index + 2]) * strength);
  }
  context.putImageData(source, 0, 0);
  return canvas.toDataURL('image/png');
}
