import * as THREE from 'three';

function hash(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function fade(t) {
  return t * t * (3 - 2 * t);
}

function noise(x, y) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = fade(x - x0);
  const fy = fade(y - y0);
  const a = hash(x0, y0);
  const b = hash(x0 + 1, y0);
  const c = hash(x0, y0 + 1);
  const d = hash(x0 + 1, y0 + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function fbm(x, y) {
  let value = 0;
  let amplitude = 0.5;
  for (let octave = 0; octave < 5; octave += 1) {
    value += amplitude * noise(x, y);
    x = x * 2 + 4;
    y = y * 2 + 4;
    amplitude *= 0.5;
  }
  return value;
}

function makeCanvas(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function fill(ctx, width, height, color) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
}

function ellipse(ctx, x, y, rx, ry, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

export function sunTexture() {
  return makeCanvas(512, 256, (ctx, width, height) => {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const n = fbm(x / 40, y / 28);
        const heat = 0.55 + n * 0.6;
        const r = Math.min(255, 210 + heat * 45);
        const g = Math.min(210, 90 + heat * 80);
        const b = Math.max(10, 20 + n * 30);
        ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
}

export function earthTexture() {
  return makeCanvas(1024, 512, (ctx, width, height) => {
    fill(ctx, width, height, '#0c4c86');
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        const n = fbm(x / 90, y / 70);
        if (n > 0.52) {
          ctx.fillStyle = n > 0.68 ? '#6d8a45' : '#2f7a3a';
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }
    const land = [
      [210, 150, 90, 70, '#3e8f45'],
      [250, 250, 46, 110, '#2f7d3c'],
      [500, 150, 70, 40, '#4c8f48'],
      [540, 230, 78, 100, '#c2a15a'],
      [700, 160, 160, 80, '#3f8a44'],
      [760, 250, 90, 50, '#6a8f42'],
      [860, 330, 48, 28, '#c47a3a'],
    ];
    land.forEach(([x, y, rx, ry, color]) => ellipse(ctx, x, y, rx, ry, color));
    ctx.fillStyle = '#f4f7fb';
    ctx.fillRect(0, 0, width, 36);
    ctx.fillRect(0, height - 42, width, 42);
  });
}

export function cloudTexture() {
  return makeCanvas(1024, 512, (ctx, width, height) => {
    ctx.clearRect(0, 0, width, height);
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        const n = fbm(x / 70 + 8, y / 40);
        if (n > 0.62) {
          ctx.fillStyle = `rgba(255,255,255,${0.35 + (n - 0.62) * 1.2})`;
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }
  });
}

export function craterTexture(base, dark) {
  return makeCanvas(512, 256, (ctx, width, height) => {
    fill(ctx, width, height, base);
    for (let i = 0; i < 70; i += 1) {
      const x = hash(i, 2) * width;
      const y = hash(i, 9) * height;
      const r = 3 + hash(i, 4) * 14;
      ellipse(ctx, x, y, r, r * 0.72, dark);
      ellipse(ctx, x - 1, y - 1, r * 0.45, r * 0.3, '#d9d3c8');
    }
  });
}

export function bandTexture(stops, spot) {
  return makeCanvas(512, 256, (ctx, width, height) => {
    for (let y = 0; y < height; y += 1) {
      const v = y / height;
      const wobble = Math.sin(v * 40) * 0.015 + Math.sin(v * 13) * 0.02;
      let color = stops[0][1];
      const sample = Math.min(0.999, Math.max(0, v + wobble));
      for (let i = 0; i < stops.length; i += 1) {
        if (sample >= stops[i][0]) color = stops[i][1];
      }
      const grain = (hash(y, 3) - 0.5) * 18;
      ctx.fillStyle = color;
      ctx.globalAlpha = 1;
      ctx.fillRect(0, y, width, 1);
      ctx.fillStyle = `rgba(255,255,255,${0.04 + Math.abs(grain) / 400})`;
      ctx.fillRect(0, y, width, 1);
    }
    if (spot) ellipse(ctx, spot.x, spot.y, spot.rx, spot.ry, spot.color);
  });
}

export function iceTexture(color) {
  return makeCanvas(512, 256, (ctx, width, height) => {
    fill(ctx, width, height, color);
    for (let y = 0; y < height; y += 2) {
      const band = 0.75 + Math.sin(y / 9) * 0.08;
      ctx.fillStyle = `rgba(255,255,255,${band * 0.18})`;
      ctx.fillRect(0, y, width, 2);
    }
    for (let i = 0; i < 30; i += 1) {
      ellipse(ctx, hash(i, 1) * width, hash(i, 6) * height, 18, 6, 'rgba(255,255,255,0.14)');
    }
  });
}

export function glowTexture() {
  return makeCanvas(256, 256, (ctx) => {
    const glow = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
    glow.addColorStop(0, 'rgba(255,248,230,0.95)');
    glow.addColorStop(0.25, 'rgba(255,186,70,0.45)');
    glow.addColorStop(0.55, 'rgba(255,120,20,0.12)');
    glow.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 256, 256);
  });
}

export function ringTexture() {
  // RingGeometry uses a flat UV from the ring centre, so the bands are circles.
  return makeCanvas(512, 512, (ctx, width) => {
    const center = width / 2;
    ctx.clearRect(0, 0, width, width);
    for (let radius = 150; radius < center; radius += 1) {
      const n = hash(radius, 5);
      if (n > 0.84) continue;
      ctx.beginPath();
      ctx.arc(center, center, radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${210 + (n * 30) | 0},${188 + (n * 24) | 0},148,${0.28 + n * 0.55})`;
      ctx.lineWidth = n > 0.7 ? 2 : 1;
      ctx.stroke();
    }
  });
}
