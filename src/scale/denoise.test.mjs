import assert from 'node:assert/strict';
import { denoisePixels } from './denoise.js';

function pixel(data, width, x, y) {
  return data[(y * width + x) * 4];
}

const width = 8;
const height = 4;
const edge = new Uint8ClampedArray(width * height * 4);
for (let y = 0; y < height; y += 1) {
  for (let x = 0; x < width; x += 1) {
    const index = (y * width + x) * 4;
    const value = x < width / 2 ? 0 : 255;
    edge[index] = value;
    edge[index + 1] = value;
    edge[index + 2] = value;
    edge[index + 3] = 255;
  }
}
const kept = denoisePixels(edge, width, height, 100);
assert.ok(pixel(kept, width, 0, 1) < 8, 'far side of a hard edge should stay dark');
assert.ok(pixel(kept, width, 7, 1) > 247, 'far side of a hard edge should stay bright');

const grain = new Uint8ClampedArray(9 * 4);
for (let i = 0; i < 9; i += 1) {
  const value = i === 4 ? 80 : 120;
  grain[i * 4] = value;
  grain[i * 4 + 1] = value;
  grain[i * 4 + 2] = value;
  grain[i * 4 + 3] = 255;
}
const smooth = denoisePixels(grain, 3, 3, 100);
const center = pixel(smooth, 3, 1, 1);
assert.ok(center > 100, `grain should move toward its neighbours, got ${center}`);

const same = denoisePixels(edge, width, height, 0);
assert.equal(pixel(same, width, 0, 0), 0);

console.log('denoise tests passed');
