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

const shot = await page.evaluate(() => {
  const stage = window.__forgeStage;
  const before = stage.cameraState();
  stage.trackShot('Earth');
  const start = stage.cameraState();
  const earth0 = stage.bodyPosition('Earth', 0);
  stage.applyTime(2);
  const mid = stage.cameraState();
  const earth4 = stage.bodyPosition('Earth', 2);
  stage.trackShot('Planet Nine');
  const nine0 = stage.bodyPosition('Planet Nine', 0);
  const nineCam = stage.cameraState();
  stage.applyTime(2);
  const nine4 = stage.bodyPosition('Planet Nine', 2);
  const nineCam4 = stage.cameraState();
  stage.wideShot();
  const wide = stage.cameraState();
  stage.setNames(true);
  const labelled = stage.cameraState();
  return {
    beforeRadius: before.radius,
    startRadius: start.radius,
    midRadius: mid.radius,
    earthGap0: Math.hypot(start.target[0] - earth0.x, start.target[1] - earth0.y, start.target[2] - earth0.z),
    earthGap4: Math.hypot(mid.target[0] - earth4.x, mid.target[1] - earth4.y, mid.target[2] - earth4.z),
    earthMoved: Math.hypot(mid.target[0] - start.target[0], mid.target[2] - start.target[2]),
    nineGap0: Math.hypot(nineCam.target[0] - nine0.x, nineCam.target[1] - nine0.y, nineCam.target[2] - nine0.z),
    nineMoved: Math.hypot(nineCam4.target[0] - nineCam.target[0], nineCam4.target[2] - nineCam.target[2]),
    nineStillThere: Math.hypot(nine4.x, nine4.z) > 7,
    wideRadius: wide.radius,
    labelled: Boolean(labelled),
  };
});
if (shot.startRadius < 11) throw new Error(`shot did not start wide: ${JSON.stringify(shot)}`);
if (shot.midRadius > shot.startRadius - 2) throw new Error(`shot did not push in: ${JSON.stringify(shot)}`);
if (shot.earthGap0 > 0.05 || shot.earthGap4 > 0.05) throw new Error(`camera missed Earth: ${JSON.stringify(shot)}`);
if (shot.earthMoved < 1) throw new Error(`Earth shot did not follow: ${JSON.stringify(shot)}`);
if (shot.nineGap0 > 0.05 || shot.nineMoved < 0.05) throw new Error(`Planet Nine shot failed: ${JSON.stringify(shot)}`);
if (shot.wideRadius < 10) throw new Error(`wide shot failed: ${JSON.stringify(shot)}`);

const limb = await page.evaluate(() => {
  const stage = window.__forgeStage;
  const marsBefore = stage.bodyPosition('Mars', 2);
  stage.setClipDuration(16);
  const marsAfter = stage.bodyPosition('Mars', 4);
  stage.setClipDuration(8);
  stage.limbShot(8);
  function offsetOf(radius, phi, theta) {
    const sinPhi = Math.sin(phi);
    return [radius * sinPhi * Math.sin(theta), radius * Math.cos(phi), radius * sinPhi * Math.cos(theta)];
  }
  function gap(time) {
    const planet = stage.bodyPosition('Planet Nine', time);
    const sun = stage.bodyPosition('Sun', time);
    const pose = stage.cameraState();
    const offset = offsetOf(pose.radius, pose.phi, pose.theta);
    const camera = [pose.target[0] + offset[0], pose.target[1] + offset[1], pose.target[2] + offset[2]];
    const toPlanet = [planet.x - camera[0], planet.y - camera[1], planet.z - camera[2]];
    const toSun = [sun.x - camera[0], sun.y - camera[1], sun.z - camera[2]];
    const planetDist = Math.hypot(...toPlanet);
    const sunDist = Math.hypot(...toSun);
    const dot = (toPlanet[0] * toSun[0] + toPlanet[1] * toSun[1] + toPlanet[2] * toSun[2]) / (planetDist * sunDist);
    const separation = Math.acos(Math.min(1, Math.max(-1, dot)));
    const alpha = Math.asin(0.18 / planetDist);
    const beta = Math.asin(Math.min(0.9, 0.62 / sunDist));
    return {
      separation,
      alpha,
      visible: (separation + beta - alpha) / (2 * beta),
    };
  }
  return {
    stretch: Math.hypot(marsAfter.x - marsBefore.x, marsAfter.y - marsBefore.y, marsAfter.z - marsBefore.z),
    start: gap(0),
    end: gap(8),
  };
});
if (limb.stretch > 0.05) throw new Error(`clip stretch moved Mars: ${JSON.stringify(limb)}`);
if (!(limb.start.visible < 0.02)) throw new Error(`sun was not hidden: ${JSON.stringify(limb)}`);
if (!(limb.end.visible > 0.1 && limb.end.visible < 0.4)) {
  throw new Error(`sun missed the limb: ${JSON.stringify(limb)}`);
}
await page.screenshot({ path: `${shotDir}/limb.png` });

await page.click('.shot-grid button::-p-text(Planet Nine)');
await page.waitForFunction(() => document.body.innerText.includes('Planet Nine shot is keyed'));
await page.click('button::-p-text(Names)');
await page.screenshot({ path: `${shotDir}/shot.png` });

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
await page.waitForFunction(() => document.body.innerText.includes('this browser'));
const scaleCopy = await page.evaluate(() => document.body.innerText);
if (scaleCopy.includes('on this Mac')) throw new Error('mac-only copy is still showing');
if (!scaleCopy.includes('this browser')) throw new Error(`browser copy missing: ${scaleCopy}`);
await page.click('button::-p-text(Stage)');
await page.click('button::-p-text(Use in Scale)');
await page.waitForFunction(() => document.body.innerText.includes('720 × 1280'));
const input = await page.waitForSelector('#scale-file');
await input.uploadFile(`${shotDir}/in.png`);
await page.waitForFunction(() => document.body.innerText.includes('64 × 64'));
await page.click('button::-p-text(Enlarge)');
await page.waitForFunction(() => document.body.innerText.includes('128 × 128'), { timeout: 120000 });
await page.click('button::-p-text(Pixels)');
await page.waitForSelector('canvas.loupe-view');
await page.screenshot({ path: `${shotDir}/pixels.png` });
await page.click('button::-p-text(Photo)');
await page.click('button::-p-text(Enlarge)');
await page.waitForFunction(() => document.body.innerText.includes('128 × 128'), { timeout: 180000 });
await page.screenshot({ path: `${shotDir}/scale.png` });

await browser.close();
console.log(JSON.stringify({ moved, pixels, exportResult, errors }, null, 2));
