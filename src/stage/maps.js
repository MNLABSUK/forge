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
