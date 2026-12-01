import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = 5195;
const jobs = new Map();

function sendJson(response, code, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(code, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  response.end(body);
}

function readBody(request, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('upload too large'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => resolve(Buffer.concat(chunks)));
    request.on('error', reject);
  });
}

function runFfmpeg(dir, fps, out) {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', [
      '-y',
      '-framerate', String(fps),
      '-i', path.join(dir, 'frame_%04d.jpg'),
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      out,
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    let errorText = '';
    child.stderr.on('data', (chunk) => {
      errorText += chunk.toString();
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(errorText.slice(-400) || `ffmpeg exited ${code}`));
    });
  });
}

async function handleApi(request, response, url) {
  if (request.method === 'GET' && url.pathname === '/api/health') {
    sendJson(response, 200, { ok: true });
    return;
  }

  if (request.method === 'POST' && url.pathname === '/api/jobs') {
    const id = Math.random().toString(36).slice(2, 10);
    const dir = path.join(os.tmpdir(), 'forge-jobs', id);
    fs.mkdirSync(dir, { recursive: true });
    jobs.set(id, { dir });
    sendJson(response, 200, { id });
    return;
  }

  const frame = url.pathname.match(/^\/api\/jobs\/([a-z0-9]+)\/frames\/(\d+)$/);
  if (request.method === 'POST' && frame) {
    const job = jobs.get(frame[1]);
    if (!job) {
      sendJson(response, 404, { error: 'Unknown job' });
      return;
    }
    const body = await readBody(request, 6_000_000);
    const filename = `frame_${frame[2].padStart(4, '0')}.jpg`;
    fs.writeFileSync(path.join(job.dir, filename), body);
    sendJson(response, 200, { ok: true });
    return;
  }

  const finish = url.pathname.match(/^\/api\/jobs\/([a-z0-9]+)\/mp4$/);
  if (request.method === 'POST' && finish) {
    const job = jobs.get(finish[1]);
    if (!job) {
      sendJson(response, 404, { error: 'Unknown job' });
      return;
    }
    const fps = Math.min(60, Math.max(1, Number(url.searchParams.get('fps')) || 24));
    const out = path.join(job.dir, 'out.mp4');
    try {
      await runFfmpeg(job.dir, fps, out);
    } catch (error) {
      sendJson(response, 500, { error: error.message });
      return;
    }
    const data = fs.readFileSync(out);
    response.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Content-Length': data.length,
    });
    response.end(data);
    fs.rmSync(job.dir, { recursive: true, force: true });
    jobs.delete(finish[1]);
    return;
  }

  sendJson(response, 404, { error: 'Not found' });
}

const vite = await createViteServer({
  root,
  server: { middlewareMode: true },
  appType: 'spa',
});

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (url.pathname.startsWith('/api/')) {
      await handleApi(request, response, url);
      return;
    }
    vite.middlewares(request, response, () => {
      response.statusCode = 404;
      response.end();
    });
  } catch (error) {
    if (!response.headersSent) sendJson(response, 500, { error: error.message });
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Forge at http://127.0.0.1:${port}`);
});
