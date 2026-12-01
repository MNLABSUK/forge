import { useRef, useState } from 'react';

const MAX_EDGE = 960;
const upscalers = { 2: null, 4: null };

function modelFor(scale) {
  return {
    scale,
    modelType: 'layers',
    path: `${import.meta.env.BASE_URL}models/x${scale}/model.json`,
    inputRange: [0, 255],
    outputRange: [0, 255],
  };
}

async function loadUpscaler(scale) {
  if (upscalers[scale]) return upscalers[scale];
  const Upscaler = (await import('upscaler')).default;
  upscalers[scale] = new Upscaler({ model: modelFor(scale) });
  return upscalers[scale];
}

function fitImage(image) {
  const longest = Math.max(image.naturalWidth, image.naturalHeight);
  if (longest <= MAX_EDGE) return image;
  const scale = MAX_EDGE / longest;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function downloadUrl(url, filename) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
}

export function ScaleView() {
  const inputRef = useRef(null);
  const [scale, setScale] = useState(2);
  const [sourceUrl, setSourceUrl] = useState('');
  const [resultUrl, setResultUrl] = useState('');
  const [sourceSize, setSourceSize] = useState(null);
  const [resultSize, setResultSize] = useState(null);
  const [split, setSplit] = useState(50);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [note, setNote] = useState('Drop a photo. Enlarge runs ESRGAN on this Mac.');
  const imageRef = useRef(null);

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
      setResultSize(null);
      setSourceSize({ width: image.naturalWidth, height: image.naturalHeight });
      setNote(`${image.naturalWidth} × ${image.naturalHeight}`);
    };
    image.src = url;
  }

  async function enlarge() {
    const image = imageRef.current;
    if (!image || busy) return;
    setBusy(true);
    setProgress(0);
    setNote('Loading the model…');
    try {
      const fitted = fitImage(image);
      const fittedWidth = fitted.naturalWidth || fitted.width;
      const fittedHeight = fitted.naturalHeight || fitted.height;
      if (fitted !== image) {
        setNote(`Working size ${fittedWidth} × ${fittedHeight}, then ${scale}×.`);
      }
      const upscaler = await loadUpscaler(scale);
      setNote('Rebuilding detail…');
      const src = await upscaler.upscale(fitted, {
        output: 'src',
        patchSize: 128,
        padding: 8,
        progress: (amount) => setProgress(Math.round(amount * 100)),
      });
      const result = new Image();
      await new Promise((resolve, reject) => {
        result.onload = resolve;
        result.onerror = () => reject(new Error('The upscaled image could not be read'));
        result.src = src;
      });
      setResultUrl(src);
      setResultSize({ width: result.naturalWidth, height: result.naturalHeight });
      setSplit(50);
      setNote(`${result.naturalWidth} × ${result.naturalHeight}`);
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
        {resultUrl ? (
          <div className="compare" style={{ aspectRatio: `${sourceSize.width} / ${sourceSize.height}` }}>
            <img src={sourceUrl} alt="Original" />
            <img src={resultUrl} alt="Upscaled" style={{ clipPath: `inset(0 0 0 ${split}%)` }} />
            <input
              className="split"
              type="range"
              min="0"
              max="100"
              value={split}
              onChange={(event) => setSplit(Number(event.target.value))}
              aria-label="Before and after"
            />
          </div>
        ) : sourceUrl ? (
          <img className="preview" src={sourceUrl} alt="Original" />
        ) : (
          <div className="drop-copy">
            <strong>Drop a photo</strong>
            <span>or choose a file. PNG and JPEG both work.</span>
          </div>
        )}
      </div>

      <div className="scale-bar">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => takeFile(event.target.files?.[0])}
        />
        <button type="button" onClick={() => inputRef.current?.click()}>
          Choose photo
        </button>
        <div className="aspects">
          {[2, 4].map((value) => (
            <button key={value} type="button" className={scale === value ? 'is-on' : ''} onClick={() => setScale(value)}>
              {value}×
            </button>
          ))}
        </div>
        <button type="button" className="accent" onClick={enlarge} disabled={!sourceUrl || busy}>
          {busy ? `Working ${progress}%` : 'Enlarge'}
        </button>
        <button type="button" className="ghost" disabled={!resultUrl} onClick={() => downloadUrl(resultUrl, `forge-${scale}x.png`)}>
          Download
        </button>
        <span className="status">{note}</span>
      </div>
    </div>
  );
}
