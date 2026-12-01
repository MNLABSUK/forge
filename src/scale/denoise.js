// Light edge-preserving smooth. amount is 0–100 and mixes toward a
// 3×3 bilateral average. A hard edge stays put. Fine grain moves.

export function denoisePixels(pixels, width, height, amount) {
  const out = new Uint8ClampedArray(pixels.length);
  if (amount <= 0) {
    out.set(pixels);
    return out;
  }
  const mix = Math.min(1, amount / 100);
  const colorSigma = 36;
  const sigma2 = colorSigma * colorSigma * 2;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      let red = 0;
      let green = 0;
      let blue = 0;
      let weightSum = 0;
      for (let oy = -1; oy <= 1; oy += 1) {
        const yy = Math.min(height - 1, Math.max(0, y + oy));
        for (let ox = -1; ox <= 1; ox += 1) {
          const xx = Math.min(width - 1, Math.max(0, x + ox));
          const sample = (yy * width + xx) * 4;
          const dr = pixels[index] - pixels[sample];
          const dg = pixels[index + 1] - pixels[sample + 1];
          const db = pixels[index + 2] - pixels[sample + 2];
          const weight = Math.exp(-(dr * dr + dg * dg + db * db) / sigma2);
          red += pixels[sample] * weight;
          green += pixels[sample + 1] * weight;
          blue += pixels[sample + 2] * weight;
          weightSum += weight;
        }
      }
      out[index] = pixels[index] * (1 - mix) + (red / weightSum) * mix;
      out[index + 1] = pixels[index + 1] * (1 - mix) + (green / weightSum) * mix;
      out[index + 2] = pixels[index + 2] * (1 - mix) + (blue / weightSum) * mix;
      out[index + 3] = pixels[index + 3];
    }
  }
  return out;
}

export function denoiseCanvas(source, amount) {
  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(source, 0, 0, width, height);
  if (amount <= 0) return canvas;
  const image = context.getImageData(0, 0, width, height);
  image.data.set(denoisePixels(image.data, width, height, amount));
  context.putImageData(image, 0, 0);
  return canvas;
}
