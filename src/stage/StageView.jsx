import { useEffect, useRef, useState } from 'react';
import { createStage } from './engine.js';

const ASPECTS = ['9:16', '16:9', '1:1'];

function degrees(radians) {
  return Math.round((radians * 180) / Math.PI * 10) / 10;
}

function radians(value) {
  return (Number(value) * Math.PI) / 180;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function StageView() {
  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const timeRef = useRef(0);
  const [snap, setSnap] = useState(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(8);
  const [playing, setPlaying] = useState(false);
  const [autoKey, setAutoKey] = useState(true);
  const [aspect, setAspect] = useState('9:16');
  const [status, setStatus] = useState('Play orbits the planets. Drag to look around, scroll to zoom.');
  const [exporting, setExporting] = useState(false);
  const autoKeyRef = useRef(true);
  const timeStateRef = useRef(0);
  autoKeyRef.current = autoKey;
  timeStateRef.current = time;

  useEffect(() => {
    const stage = createStage(canvasRef.current, { onChange: setSnap });
    stageRef.current = stage;
    window.__forgeStage = stage;
    return () => {
      window.__forgeStage = null;
      stage.dispose();
      stageRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!playing) return undefined;
    let last = performance.now();
    let frame = 0;
    const loop = (now) => {
      const delta = Math.min(0.05, (now - last) / 1000);
      last = now;
      const next = timeRef.current + delta;
      if (next >= duration) {
        timeRef.current = duration;
        stageRef.current?.applyTime(duration);
        setTime(duration);
        setPlaying(false);
        return;
      }
      timeRef.current = next;
      stageRef.current?.applyTime(next);
      setTime(next);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing, duration]);

  const selected = snap?.objects.find((item) => item.id === snap.selectedId) || null;

  function seek(next) {
    const clamped = Math.min(duration, Math.max(0, next));
    timeRef.current = clamped;
    setTime(clamped);
    stageRef.current?.applyTime(clamped);
    setPlaying(false);
  }

  function changePose(part, index, value) {
    if (!selected) return;
    const pose = {
      position: selected.pose.position.slice(),
      rotation: selected.pose.rotation.slice(),
      scale: selected.pose.scale.slice(),
    };
    pose[part][index] = part === 'rotation' ? radians(value) : Number(value);
    stageRef.current.patchPose(
      { [part]: pose[part] },
      autoKeyRef.current,
      timeStateRef.current,
    );
  }

  async function exportVideo() {
    const stage = stageRef.current;
    if (!stage || exporting) return;
    const [width, height] = stage.aspects[aspect];
    const fps = 24;
    const frames = Math.max(1, Math.round(duration * fps));
    setExporting(true);
    setPlaying(false);
    setStatus('Rendering frames…');
    try {
      const blob = await stage.exportClip({
        frames,
        fps,
        width,
        height,
        duration,
        onProgress: (done, total) => setStatus(`Rendering ${done} / ${total}`),
      });
      downloadBlob(blob, `forge-${aspect.replace(':', 'x')}.mp4`);
      setStatus('Export saved.');
      seek(timeRef.current);
    } catch (error) {
      setStatus(error.message || 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="stage">
      <aside className="rail">
        <p className="rail-label">Add</p>
        <div className="add-grid">
          {['sphere', 'box', 'cylinder', 'ring'].map((type) => (
            <button key={type} type="button" onClick={() => stageRef.current?.addObject(type)}>
              {type[0].toUpperCase() + type.slice(1)}
            </button>
          ))}
        </div>
        <p className="rail-label">Scene</p>
        <ul className="object-list">
          {snap?.objects.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={item.id === snap.selectedId ? 'is-on' : ''}
                onClick={() => stageRef.current?.select(item.id)}
              >
                {item.name}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="ghost" onClick={() => stageRef.current?.removeSelected()} disabled={!selected}>
          Remove
        </button>
      </aside>

      <div className="viewport-wrap">
        <canvas ref={canvasRef} className="viewport" />
        <div className="frame-tag">{aspect}</div>
      </div>

      <aside className="inspector">
        <p className="rail-label">Object</p>
        {selected ? (
          <>
            <label className="field">
              Colour
              <input
                type="color"
                value={selected.color}
                onChange={(event) => stageRef.current?.setColor(event.target.value)}
              />
            </label>
            <Tuple
              label="Position"
              values={selected.pose.position}
              onChange={(index, value) => changePose('position', index, value)}
            />
            <Tuple
              label="Rotation"
              values={selected.pose.rotation.map(degrees)}
              onChange={(index, value) => changePose('rotation', index, value)}
            />
            <Tuple
              label="Scale"
              values={selected.pose.scale}
              step="0.05"
              onChange={(index, value) => changePose('scale', index, value)}
            />
            <label className="field">
              Roughness
              <input
                type="range"
                min="0.05"
                max="1"
                step="0.01"
                value={selected.roughness}
                onChange={(event) => stageRef.current?.setRoughness(Number(event.target.value))}
              />
            </label>
            <div className="row">
              <button type="button" onClick={() => stageRef.current?.keyObject(time)}>
                Key object
              </button>
              <button type="button" className="ghost" onClick={() => stageRef.current?.clearObjectKey(time)}>
                Clear key
              </button>
            </div>
          </>
        ) : (
          <p className="muted">Click an object in the view.</p>
        )}

        <p className="rail-label">Light</p>
        <label className="field">
          Key
          <input
            type="range"
            min="0"
            max="5"
            step="0.05"
            value={snap?.keyLight ?? 2.4}
            onChange={(event) => stageRef.current?.setKeyLight(Number(event.target.value))}
          />
        </label>
        <label className="field">
          Rim
          <input
            type="range"
            min="0"
            max="4"
            step="0.05"
            value={snap?.rimLight ?? 1.1}
            onChange={(event) => stageRef.current?.setRimLight(Number(event.target.value))}
          />
        </label>
        <button type="button" onClick={() => stageRef.current?.keyCamera(time)}>
          Key camera
        </button>
      </aside>

      <footer className="timeline">
        <button type="button" onClick={() => setPlaying((value) => !value)} disabled={exporting}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <input
          className="scrub"
          type="range"
          min="0"
          max={duration}
          step="0.01"
          value={time}
          onChange={(event) => seek(Number(event.target.value))}
          aria-label="Time"
        />
        <span className="time-read">{time.toFixed(2)}s</span>
        <label className="inline">
          Length
          <input
            type="number"
            min="1"
            max="8"
            step="1"
            value={duration}
            onChange={(event) => {
              const next = Math.min(8, Math.max(1, Number(event.target.value) || 1));
              setDuration(next);
              if (timeRef.current > next) seek(next);
            }}
          />
        </label>
        <label className="check">
          <input type="checkbox" checked={autoKey} onChange={(event) => setAutoKey(event.target.checked)} />
          Auto key
        </label>
        <div className="aspects">
          {ASPECTS.map((item) => (
            <button key={item} type="button" className={item === aspect ? 'is-on' : ''} onClick={() => setAspect(item)}>
              {item}
            </button>
          ))}
        </div>
        <button type="button" className="accent" onClick={exportVideo} disabled={exporting}>
          {exporting ? 'Exporting' : 'Export MP4'}
        </button>
        <span className="status">{status}</span>
      </footer>
    </div>
  );
}

function Tuple({ label, values, onChange, step = '0.05' }) {
  const names = ['X', 'Y', 'Z'];
  return (
    <fieldset className="tuple">
      <legend>{label}</legend>
      {values.map((value) => Math.round(Number(value) * 100) / 100).map((value, index) => (
        <label key={names[index]}>
          {names[index]}
          <input
            type="number"
            step={step}
            value={Number.isFinite(value) ? value : 0}
            onChange={(event) => onChange(index, event.target.value)}
          />
        </label>
      ))}
    </fieldset>
  );
}
