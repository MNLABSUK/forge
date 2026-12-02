import * as THREE from 'three';

const FILES = {
  sun: 'sun.webp',
  mercury: 'mercury.webp',
  venus: 'venus.webp',
  earthDay: 'earth-day.webp',
  earthNight: 'earth-night.webp',
  earthClouds: 'earth-clouds.webp',
  earthNormal: 'earth-normal.webp',
  earthSpecular: 'earth-specular.webp',
  moon: 'moon.webp',
  mars: 'mars.webp',
  jupiter: 'jupiter.webp',
  saturn: 'saturn.webp',
  saturnRing: 'saturn-ring.webp',
  uranus: 'uranus.webp',
  neptune: 'neptune.webp',
  pluto: 'pluto.webp',
  sky: 'milky-way.webp',
};

const LINEAR = new Set(['earthNormal', 'earthSpecular', 'saturnRing']);
const cache = new Map();

function fileUrl(detail, file) {
  return `${import.meta.env.BASE_URL}textures/${detail}/${file}`;
}

function loadOne(detail, name) {
  const key = `${detail}/${name}`;
  if (cache.has(key)) return cache.get(key);
  const promise = new Promise((resolve) => {
    new THREE.TextureLoader().load(fileUrl(detail, FILES[name]), (texture) => {
      texture.colorSpace = LINEAR.has(name) ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      texture.wrapS = THREE.RepeatWrapping;
      resolve(texture);
    }, undefined, () => resolve(null));
  });
  cache.set(key, promise);
  return promise;
}

export async function loadPlanetMaps(detail) {
  const maps = {};
  await Promise.all(Object.keys(FILES).map(async (name) => {
    let texture = await loadOne(detail, name);
    if (!texture && detail !== '2k') texture = await loadOne('2k', name);
    maps[name] = texture;
  }));
  return maps;
}

export function roughnessFromSpecular(specular) {
  const image = specular.image;
  if (!image?.width) return null;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const smooth = data[i];
    const rough = 255 - smooth;
    data[i] = rough;
    data[i + 1] = rough;
    data[i + 2] = rough;
  }
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

// Solar System Scope ships the rings as a radial strip. RingGeometry UVs are a
// top-down square, so the strip has to be swept into circles or the disc
// reads as a blank ball from above.
export function ringDiscFromStrip(strip, innerOverOuter = 1.45 / 2.35) {
  const image = strip?.image;
  if (!image?.width || !image?.height) return null;
  const size = 1024;
  const sample = document.createElement('canvas');
  sample.width = image.width;
  sample.height = image.height;
  const source = sample.getContext('2d', { willReadFrequently: true });
  source.drawImage(image, 0, 0);
  const pixels = source.getImageData(0, 0, image.width, image.height).data;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const output = context.createImageData(size, size);
  const data = output.data;
  const midY = Math.floor(image.height / 2);
  const inner = Math.min(0.95, Math.max(0.05, innerOverOuter));
  for (let y = 0; y < size; y += 1) {
    const dy = ((y + 0.5) / size) * 2 - 1;
    for (let x = 0; x < size; x += 1) {
      const dx = ((x + 0.5) / size) * 2 - 1;
      const radius = Math.hypot(dx, dy);
      const index = (y * size + x) * 4;
      if (radius > 1 || radius < inner) continue;
      const u = (radius - inner) / (1 - inner);
      const sx = Math.min(image.width - 1, Math.floor(u * (image.width - 1)));
      const sourceIndex = (midY * image.width + sx) * 4;
      data[index] = pixels[sourceIndex];
      data[index + 1] = pixels[sourceIndex + 1];
      data[index + 2] = pixels[sourceIndex + 2];
      data[index + 3] = pixels[sourceIndex + 3];
    }
  }
  context.putImageData(output, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
