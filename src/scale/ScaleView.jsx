import { useEffect, useRef, useState } from 'react';
import { denoiseCanvas } from './denoise.js';
import { outputPlan, planNote } from './plan.js';
import { sharpenImage } from './sharpen.js';

const SCALES = [2, 3, 4];
const upscalers = {};

function modelFor(scale, kind) {
  const root = kind === 'photo' ? 'photo' : 'models';
  return {
    scale,
    modelType: 'layers',
    path: `${import.meta.env.BASE_URL}${root}/x${scale}/model.json`,
    inputRange: [0, 255],
    outputRange: [0, 255],
  };
}

async function loadUpscaler(scale, kind) {
  const key = `${kind}:${scale}`;
  if (upscalers[key]) return upscalers[key];
  const Upscaler = (await import('upscaler')).default;
  upscalers[key] = new Upscaler({ model: modelFor(scale, kind) });
  return upscalers[key];
}

function fitToPlan(image, plan) {
  if (plan.inputWidth === image.naturalWidth && plan.inputHeight === image.naturalHeight && image.naturalWidth) {
    return image;
  }
  const canvas = document.createElement('canvas');
  canvas.width = plan.inputWidth;
  canvas.height = plan.inputHeight;
  const context = canvas.getContext('2d');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function loadImage(src) {
  const image = new Image();
  return new Promise((resolve, reject) => {
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The upscaled image could not be read'));
    image.src = src;
  });
}

function downloadUrl(url, filename) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
}

function paintLoupe(canvas, source, result, focus) {
  const width = Math.max(1, Math.round(canvas.clientWidth || 640));
  const height = Math.max(1, Math.round(canvas.clientHeight || 420));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext('2d');
  context.imageSmoothingEnabled = false;
  context.fillStyle = '#101114';
  context.fillRect(0, 0, width, height);
  const ratio = result.naturalWidth / source.naturalWidth;
  const centerX = focus.x * result.naturalWidth;
  const centerY = focus.y * result.naturalHeight;
  const half = width / 2;
  const sourceX = centerX / ratio - half / ratio / 2;
  const sourceY = centerY / ratio - height / ratio / 2;
  context.drawImage(source, sourceX, sourceY, half / ratio, height / ratio, 0, 0, half, height);
  context.drawImage(result, centerX - half / 2, centerY - height / 2, half, height, half, 0, half, height);
  context.strokeStyle = 'rgba(224, 161, 90, 0.9)';
  context.beginPath();
  context.moveTo(half + 0.5, 0);
  context.lineTo(half + 0.5, height);
  context.stroke();
}

export function ScaleView({ incoming }) {
  const inputRef = useRef(null);
  const imageRef = useRef(null);
  const resultRef = useRef(null);
  const loupeRef = useRef(null);
  const dragRef = useRef(null);
  const [scale, setScale] = useState(2);
  const [kind, setKind] = useState('fast');
  const [crisp, setCrisp] = useState(30);
  const [denoise, setDenoise] = useState(15);
  const [sourceUrl, setSourceUrl] = useState('');
  const [resultUrl, setResultUrl] = useState('');
  const [sourceSize, setSourceSize] = useState(null);
  const [split, setSplit] = useState(50);
  const [view, setView] = useState('fit');
  const [focus, setFocus] = useState({ x: 0.5, y: 0.5 });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [note, setNote] = useState('Drop a photo. Enlarge runs in this browser. The file stays on this computer.');

  function takeFile(file) {
    if (!file || !file.type.startsWith('image/')) {
      setNote('Choose an image file.');
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      imageRef.current = image;
      setSourceUrl(url);
      setResultUrl('');
      resultRef.current = null;
      setView('fit');
      setFocus({ x: 0.5, y: 0.5 });
      setSourceSize({ width: image.naturalWidth, height: image.naturalHeight });
      setNote(planNote(image.naturalWidth, image.naturalHeight, scale));
    };
    image.src = url;
  }

  useEffect(() => {
    if (incoming?.file) takeFile(incoming.file);
  }, [incoming]);

  useEffect(() => {
    const canvas = loupeRef.current;
    if (view !== 'pixels' || !canvas || !imageRef.current || !resultRef.current) return undefined;
    paintLoupe(canvas, imageRef.current, resultRef.current, focus);
    return undefined;
  }, [view, focus, resultUrl]);

  function chooseScale(value) {
    setScale(value);
    if (sourceSize && !busy) setNote(planNote(sourceSize.width, sourceSize.height, value));
  }

  function pan(event) {
    const result = resultRef.current;
    if (!result) return;
    setFocus((current) => ({
      x: Math.min(1, Math.max(0, current.x - event.movementX / result.naturalWidth)),
      y: Math.min(1, Math.max(0, current.y - event.movementY / result.naturalHeight)),
    }));
  }

  async function enlarge() {
    const image = imageRef.current;
    if (!image || busy) return;
    setBusy(true);
    setProgress(0);
    setNote(kind === 'photo' ? 'Loading the photo model…' : 'Loading the model…');
    try {
      const plan = outputPlan(image.naturalWidth, image.naturalHeight, scale);
      if (plan.reduced) {
        setNote(`Fitting to ${plan.inputWidth} × ${plan.inputHeight} so ${scale}× stays near 4096.`);
      }
      let fitted = fitToPlan(image, plan);
      if (denoise > 0) {
        setNote('Smoothing noise…');
        await new Promise((resolve) => setTimeout(resolve, 0));
        fitted = denoiseCanvas(fitted, denoise);
      }
      const upscaler = await loadUpscaler(scale, kind);
      setNote(kind === 'photo' ? 'Rebuilding detail with the photo model…' : 'Rebuilding detail…');
      const src = await upscaler.upscale(fitted, {
        output: 'src',
        patchSize: 128,
        padding: 8,
        progress: (amount) => setProgress(Math.round(amount * 100)),
      });
      let finalSrc = src;
      if (crisp > 0) {
        setNote('Crispening…');
        await new Promise((resolve) => setTimeout(resolve, 0));
        const enlarged = await loadImage(src);
        finalSrc = sharpenImage(enlarged, crisp);
      }
      const result = await loadImage(finalSrc);
      resultRef.current = result;
      setResultUrl(finalSrc);
      setSplit(50);
      setView('fit');
      setNote(`${result.naturalWidth} × ${result.naturalHeight}. Pixels shows this at 1:1. The file stays on this computer.`);
    } catch (error) {
      setNote(error.message || 'Upscale failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="scale">
      <div
        className="drop"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          takeFile(event.dataTransfer.files?.[0]);
        }}
      >
        {resultUrl && view === 'pixels' ? (
          <div className="loupe">
            <canvas
              ref={loupeRef}
              className="loupe-view"
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                dragRef.current = true;
              }}
              onPointerUp={() => {
                dragRef.current = false;
              }}
              onPointerMove={(event) => {
                if (dragRef.current) pan(event);
              }}
            />
            <div className="loupe-tag">Original pixels</div>
            <div className="loupe-tag right">Enlarged 1:1</div>
          </div>
        ) : resultUrl ? (
          <div className="compare" style={{ aspectRatio: `${sourceSize.width} / ${sourceSize.height}` }}>
            <img src={sourceUrl} alt="Original" />
            <img src={resultUrl} alt="Upscaled" style={{ clipPath: `inset(0 0 0 ${split}%)` }} />
            <input
              className="split"
              type="range"
              min="0"
              max="100"
              value={split}
              role="slider"
              aria-label="Before and after"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={split}
              onChange={(event) => setSplit(Number(event.target.value))}
            />
          </div>
        ) : sourceUrl ? (
          <img className="preview" src={sourceUrl} alt="Original" />
        ) : (
          <div className="drop-copy">
            <strong>Drop a photo</strong>
            <span>PNG or JPEG. Fast is quick. Photo keeps more detail.</span>
          </div>
        )}
      </div>

      <div className="scale-bar">
        <input
          ref={inputRef}
          id="scale-file"
          type="file"
          accept="image/*"
          hidden
          aria-label="Choose a photo"
          onChange={(event) => takeFile(event.target.files?.[0])}
        />
        <button type="button" onClick={() => inputRef.current?.click()}>
          Choose photo
        </button>
        <div className="aspects">
          {SCALES.map((value) => (
            <button key={value} type="button" className={scale === value ? 'is-on' : ''} onClick={() => chooseScale(value)}>
              {value}×
            </button>
          ))}
        </div>
        <div className="aspects">
          <button type="button" className={kind === 'fast' ? 'is-on' : ''} onClick={() => setKind('fast')}>
            Fast
          </button>
          <button type="button" className={kind === 'photo' ? 'is-on' : ''} onClick={() => setKind('photo')}>
            Photo
          </button>
        </div>
        <label className="crisp">
          Denoise {denoise}
          <input
            type="range"
            min="0"
            max="100"
            value={denoise}
            onChange={(event) => setDenoise(Number(event.target.value))}
            aria-label="Denoise"
          />
        </label>
        <label className="crisp">
          Crisp {crisp}
          <input
            type="range"
            min="0"
            max="100"
            value={crisp}
            onChange={(event) => setCrisp(Number(event.target.value))}
            aria-label="Crisp"
          />
        </label>
        {resultUrl ? (
          <div className="aspects">
            <button type="button" className={view === 'fit' ? 'is-on' : ''} onClick={() => setView('fit')}>
              Fit
            </button>
            <button type="button" className={view === 'pixels' ? 'is-on' : ''} onClick={() => setView('pixels')}>
              Pixels
            </button>
          </div>
        ) : null}
        <button type="button" className="accent" onClick={enlarge} disabled={!sourceUrl || busy}>
          {busy ? `Working ${progress}%` : 'Enlarge'}
        </button>
        <button
          type="button"
          className="ghost"
          disabled={!resultUrl}
          onClick={() => downloadUrl(resultUrl, `forge-${kind}-${scale}x.png`)}
        >
          Download
        </button>
        <span className="status" role="status" aria-live="polite">{note}</span>
      </div>
    </div>
  );
}
