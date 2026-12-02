// One-off. Downloads Solar System Scope maps (CC BY 4.0) and the NASA Pluto mosaic,
// then writes compressed WebP files under public/textures. Forge does not download these at runtime.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CWEBP = '/opt/homebrew/bin/cwebp';
const ROOT = path.resolve('public/textures');
const TMP = '/tmp/forge-tex-src';
const SCOPE = 'https://www.solarsystemscope.com/textures/download/';
const PLUTO = 'https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/p/l/pluto_color_mapmosaic.jpg';

const JOBS = [
  ['2k', '2k_sun.jpg', 'sun.webp', 80],
  ['2k', '2k_mercury.jpg', 'mercury.webp', 80],
  ['2k', '2k_venus_atmosphere.jpg', 'venus.webp', 80],
  ['2k', '2k_earth_daymap.jpg', 'earth-day.webp', 82],
  ['2k', '2k_earth_nightmap.jpg', 'earth-night.webp', 80],
  ['2k', '2k_earth_clouds.jpg', 'earth-clouds.webp', 80],
  ['2k', '2k_earth_normal_map.tif', 'earth-normal.webp', 90],
  ['2k', '2k_earth_specular_map.tif', 'earth-specular.webp', 86],
  ['2k', '2k_moon.jpg', 'moon.webp', 80],
  ['2k', '2k_mars.jpg', 'mars.webp', 80],
  ['2k', '2k_jupiter.jpg', 'jupiter.webp', 80],
  ['2k', '2k_saturn.jpg', 'saturn.webp', 80],
  ['2k', '2k_saturn_ring_alpha.png', 'saturn-ring.webp', 84],
  ['2k', '2k_uranus.jpg', 'uranus.webp', 80],
  ['2k', '2k_neptune.jpg', 'neptune.webp', 80],
  ['2k', '2k_stars_milky_way.jpg', 'milky-way.webp', 76],
  ['8k', '8k_sun.jpg', 'sun.webp', 68],
  ['8k', '8k_mercury.jpg', 'mercury.webp', 68],
  ['8k', '8k_earth_daymap.jpg', 'earth-day.webp', 70],
  ['8k', '8k_earth_nightmap.jpg', 'earth-night.webp', 66],
  ['8k', '8k_earth_clouds.jpg', 'earth-clouds.webp', 66],
  ['8k', '8k_moon.jpg', 'moon.webp', 68],
  ['8k', '8k_mars.jpg', 'mars.webp', 68],
  ['8k', '8k_jupiter.jpg', 'jupiter.webp', 66],
  ['8k', '8k_saturn.jpg', 'saturn.webp', 66],
  ['8k', '8k_saturn_ring_alpha.png', 'saturn-ring.webp', 72],
  ['8k', '8k_stars_milky_way.jpg', 'milky-way.webp', 62],
  ['8k', '4k_venus_atmosphere.jpg', 'venus.webp', 70],
];

fs.mkdirSync(TMP, { recursive: true });

async function download(url, dest, referer) {
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0',
      Referer: referer,
    },
  });
  if (!response.ok) throw new Error(`${url} -> ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 2000 || bytes[0] === 0x3c) throw new Error(`${url} was not an image (${bytes.length} bytes)`);
  fs.writeFileSync(dest, bytes);
  return bytes.length;
}

function toWebp(src, dest, quality) {
  let input = src;
  if (src.endsWith('.tif') || src.endsWith('.tiff')) {
    const png = `${src}.png`;
    const converted = spawnSync('sips', ['-s', 'format', 'png', src, '--out', png], { encoding: 'utf8' });
    if (converted.status !== 0) throw new Error(`sips failed for ${src}\n${converted.stderr}`);
    input = png;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const encoded = spawnSync(CWEBP, ['-q', String(quality), input, '-o', dest], { encoding: 'utf8' });
  if (encoded.status !== 0) throw new Error(`cwebp failed for ${src}\n${encoded.stderr}`);
}

for (const [folder, file, out, quality] of JOBS) {
  const src = path.join(TMP, file);
  if (!fs.existsSync(src)) {
    const bytes = await download(`${SCOPE}${file}`, src, 'https://www.solarsystemscope.com/textures/');
    console.log('got', file, bytes);
  }
  const dest = path.join(ROOT, folder, out);
  toWebp(src, dest, quality);
  console.log('webp', dest, fs.statSync(dest).size);
}

const plutoSrc = path.join(TMP, 'pluto-nasa.jpg');
await download(PLUTO, plutoSrc, 'https://science.nasa.gov/');
const plutoOut = path.join(ROOT, '2k', 'pluto.webp');
const plutoSized = path.join(TMP, 'pluto-2k.jpg');
const sized = spawnSync('sips', ['-Z', '2048', plutoSrc, '--out', plutoSized], { encoding: 'utf8' });
if (sized.status !== 0) throw new Error(sized.stderr);
toWebp(plutoSized, plutoOut, 82);
console.log('webp', plutoOut, fs.statSync(plutoOut).size);

let total = 0;
for (const folder of ['2k', '8k']) {
  for (const name of fs.readdirSync(path.join(ROOT, folder))) {
    total += fs.statSync(path.join(ROOT, folder, name)).size;
  }
}
console.log('total bytes', total);
