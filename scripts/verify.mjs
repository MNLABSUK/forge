import puppeteer from 'puppeteer-core';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const shotDir = '/tmp/forge-verify';
fs.mkdirSync(shotDir, { recursive: true });
spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc=size=64x64:rate=1', '-frames:v', '1', `${shotDir}/in.png`], { stdio: 'ignore' });

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ['--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage();
page.setDefaultTimeout(120000);
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

await page.setViewport({ width: 1280, height: 800 });
await page.goto('http://127.0.0.1:5195', { waitUntil: 'networkidle0' });
await page.waitForSelector('canvas.viewport');
await page.waitForFunction(() => window.__forgeStage);
const moved = await page.evaluate(() => {
  const stage = window.__forgeStage;
  const a = stage.bodyPosition('Earth', 0);
  const b = stage.bodyPosition('Earth', 1);
  const m0 = stage.bodyPosition('Moon', 0);
  const m1 = stage.bodyPosition('Moon', 1);
  return {
    earth: Math.hypot(b.x - a.x, b.z - a.z),
    moon: Math.hypot(m1.x - m0.x, m1.y - m0.y, m1.z - m0.z),
  };
});
if (moved.earth < 1) throw new Error(`earth did not move: ${JSON.stringify(moved)}`);
if (moved.moon < 0.12) throw new Error(`moon did not move: ${JSON.stringify(moved)}`);

await page.click('button::-p-text(Box)');
await page.waitForFunction(() => document.body.innerText.includes('Box'));
await page.screenshot({ path: `${shotDir}/stage.png` });

const pixels = await page.evaluate(() => {
  const canvas = document.querySelector('canvas.viewport');
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  if (!gl) return { webgl: false };
  const sample = document.createElement('canvas');
  sample.width = canvas.width;
  sample.height = canvas.height;
  return { webgl: true, width: canvas.width, height: canvas.height };
});

const exportResult = await page.evaluate(async () => {
  const blob = await window.__forgeStage.exportClip({
    frames: 6,
    fps: 24,
    width: 360,
    height: 640,
    duration: 0.25,
  });
  return { type: blob.type, size: blob.size };
});
if (exportResult.type !== 'video/mp4' || exportResult.size < 1000) {
  throw new Error(`bad export ${JSON.stringify(exportResult)}`);
}

await page.click('button::-p-text(Scale)');
const input = await page.waitForSelector('input[type=file]');
await input.uploadFile(`${shotDir}/in.png`);
await page.waitForFunction(() => document.body.innerText.includes('64 × 64'));
await page.click('button::-p-text(Enlarge)');
await page.waitForFunction(() => document.body.innerText.includes('128 × 128'), { timeout: 120000 });
await page.screenshot({ path: `${shotDir}/scale.png` });

await browser.close();
console.log(JSON.stringify({ moved, pixels, exportResult, errors }, null, 2));
