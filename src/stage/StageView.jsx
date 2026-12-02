import { useEffect, useRef, useState } from 'react';
import { createStage } from './engine.js';
import { gradeFrame } from './grade.js';
import { clearSession, loadSession, saveSession } from './session.js';

const ASPECTS = ['9:16', '16:9', '1:1'];
const SHOTS = ['Wide', 'Earth', 'Saturn', 'Jupiter', 'Planet Nine', 'Limb'];
const GUIDE_KEY = 'forge-guide-seen';
const HISTORY_LIMIT = 50;
const STEPS = [
  'Pick a shot on the left.',
  'Press Play, or scrub the timeline.',
  'Export MP4, or send the frame to Scale.',
];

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

function typingTarget(target) {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

function guideSeen() {
  if (navigator.webdriver) return true;
  try {
    return localStorage.getItem(GUIDE_KEY) === '1';
  } catch {
    return false;
  }
}

export function StageView({ onUseInScale }) {
  const canvasRef = useRef(null);
  const gradeRef = useRef(null);
  const stageRef = useRef(null);
  const fileRef = useRef(null);
  const timeRef = useRef(0);
  const [snap, setSnap] = useState(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(8);
  const [playing, setPlaying] = useState(false);
  const [autoKey, setAutoKey] = useState(true);
  const [aspect, setAspect] = useState('9:16');
  const [quality, setQuality] = useState(720);
  const [names, setNamesOn] = useState(false);
  const [shot, setShot] = useState('Wide');
  const [sharp, setSharp] = useState(false);
  const [preview, setPreview] = useState(false);
  const [status, setStatus] = useState('Play orbits the planets. Pick a shot on the left, then Play.');
  const [exporting, setExporting] = useState(false);
  const [restored, setRestored] = useState(false);
  const [guide, setGuide] = useState(() => !guideSeen());
  const [guideStep, setGuideStep] = useState(0);
  const [credits, setCredits] = useState(false);
  const autoKeyRef = useRef(true);
  const timeStateRef = useRef(0);
  const aspectRef = useRef(aspect);
  const qualityRef = useRef(quality);
  const namesRef = useRef(names);
  const shotRef = useRef(shot);
  const sharpRef = useRef(sharp);
  const previewRef = useRef(preview);
  const playingRef = useRef(playing);
  const exportingRef = useRef(exporting);
  const durationRef = useRef(duration);
  const guideRef = useRef(guide);
  const creditsRef = useRef(credits);
  const historyRef = useRef([]);
  const indexRef = useRef(0);
  const muteRef = useRef(true);
  const coalesceRef = useRef(false);
  const seedRef = useRef(null);
  const saveTimer = useRef(0);
  const undoRef = useRef(() => {});
  const redoRef = useRef(() => {});
  const seekRef = useRef(() => {});
  const runShotRef = useRef(() => {});
  const toggleNamesRef = useRef(() => {});
  const guideButtonRef = useRef(null);
  const canEncode = typeof VideoEncoder !== 'undefined';

  autoKeyRef.current = autoKey;
  timeStateRef.current = time;
  aspectRef.current = aspect;
  qualityRef.current = quality;
  namesRef.current = names;
  shotRef.current = shot;
  sharpRef.current = sharp;
  previewRef.current = preview;
  playingRef.current = playing;
  exportingRef.current = exporting;
  durationRef.current = duration;
  guideRef.current = guide;
  creditsRef.current = credits;

  function collect() {
    const stage = stageRef.current;
    if (!stage) return null;
    return {
      version: 1,
      aspect: aspectRef.current,
      quality: qualityRef.current,
      autoKey: autoKeyRef.current,
      names: namesRef.current,
      shot: shotRef.current,
      sharp: sharpRef.current,
      preview: previewRef.current,
      stage: stage.serialize(),
    };
  }

  function pushHistory(project) {
    if (!project || muteRef.current) return;
    const json = JSON.stringify(project);
    const history = historyRef.current;
    const index = indexRef.current;
    if (history[index] === json) return;
    if (coalesceRef.current) {
      history[index] = json;
      return;
    }
    history.splice(index + 1);
    history.push(json);
    while (history.length > HISTORY_LIMIT) history.shift();
    indexRef.current = history.length - 1;
  }

  function scheduleSave() {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const project = collect();
      if (project) saveSession(project);
    }, 3000);
  }

  function applyProject(project) {
    const stage = stageRef.current;
    if (!stage || !project?.stage) return;
    muteRef.current = true;
    stage.restore(project.stage);
    aspectRef.current = project.aspect || '9:16';
    qualityRef.current = project.quality || 720;
    autoKeyRef.current = project.autoKey !== false;
    namesRef.current = Boolean(project.names);
    shotRef.current = project.shot || 'Wide';
    sharpRef.current = Boolean(project.sharp);
    previewRef.current = Boolean(project.preview);
    setAspect(aspectRef.current);
    setQuality(qualityRef.current);
    setAutoKey(autoKeyRef.current);
    setNamesOn(namesRef.current);
    setShot(shotRef.current);
    setSharp(sharpRef.current);
    setPreview(previewRef.current);
    const span = project.stage.clipDuration || 8;
    setDuration(span);
    durationRef.current = span;
    if (timeRef.current > span) {
      timeRef.current = span;
      setTime(span);
    }
    stage.applyTime(timeRef.current);
    muteRef.current = false;
  }

  function undo() {
    if (indexRef.current <= 0) return;
    indexRef.current -= 1;
    applyProject(JSON.parse(historyRef.current[indexRef.current]));
    setStatus('Undid the last change.');
  }

  function redo() {
    if (indexRef.current >= historyRef.current.length - 1) return;
    indexRef.current += 1;
    applyProject(JSON.parse(historyRef.current[indexRef.current]));
    setStatus('Redid the change.');
  }

  undoRef.current = undo;
  redoRef.current = redo;

  useEffect(() => {
    const stage = createStage(canvasRef.current, {
      onChange: (next) => {
        setSnap(next);
        if (!muteRef.current) {
          pushHistory(collect());
          scheduleSave();
        }
      },
    });
    stageRef.current = stage;
    window.__forgeStage = stage;
    muteRef.current = true;
    seedRef.current = collect();
    historyRef.current = [JSON.stringify(seedRef.current)];
    indexRef.current = 0;
    let cancel = false;
    loadSession().then((saved) => {
      if (cancel || !saved?.stage) {
        muteRef.current = false;
        return;
      }
      applyProject(saved);
      historyRef.current = [JSON.stringify(seedRef.current), JSON.stringify(collect())];
      indexRef.current = 1;
      setRestored(true);
      setStatus('Last session restored.');
      muteRef.current = false;
    }).catch(() => {
      muteRef.current = false;
    });
    return () => {
      cancel = true;
      window.clearTimeout(saveTimer.current);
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
      const span = durationRef.current;
      if (next >= span) {
        timeRef.current = span;
        stageRef.current?.applyTime(span);
        setTime(span);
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
  }, [playing]);

  useEffect(() => {
    if (!preview) return undefined;
    let frame = 0;
    const draw = () => {
      const source = canvasRef.current;
      const dest = gradeRef.current;
      if (source && dest && source.width > 0) gradeFrame(source, dest);
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [preview]);

  useEffect(() => {
    if (guide) guideButtonRef.current?.focus();
  }, [guide, guideStep]);

  const selected = snap?.objects.find((item) => item.id === snap.selectedId) || null;

  function seek(next) {
    const span = durationRef.current;
    const clamped = Math.min(span, Math.max(0, next));
    timeRef.current = clamped;
    setTime(clamped);
    stageRef.current?.applyTime(clamped);
    setPlaying(false);
  }

  seekRef.current = seek;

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

  function runShot(name) {
    const stage = stageRef.current;
    if (!stage || exportingRef.current) return;
    setPlaying(false);
    setShot(name);
    shotRef.current = name;
    if (name === 'Wide') {
      stage.wideShot();
      setStatus('Wide view. Camera keys cleared.');
      return;
    }
    if (name === 'Limb') {
      stage.limbShot(durationRef.current);
      setNamesOn(false);
      namesRef.current = false;
      stage.setNames(false);
      seek(0);
      setStatus('Sun on the limb is keyed. Press Play.');
      return;
    }
    stage.trackShot(name, durationRef.current);
    seek(0);
    setStatus(`${name} shot is keyed. Press Play.`);
  }

  runShotRef.current = runShot;

  function toggleNames() {
    const next = !namesRef.current;
    setNamesOn(next);
    namesRef.current = next;
    stageRef.current?.setNames(next);
    setStatus(next ? 'Names are on.' : 'Names are off.');
  }

  toggleNamesRef.current = toggleNames;

  function beginGesture() {
    if (muteRef.current) return;
    coalesceRef.current = false;
    pushHistory(collect());
    const history = historyRef.current;
    history.push(history[indexRef.current]);
    while (history.length > HISTORY_LIMIT) history.shift();
    indexRef.current = history.length - 1;
    coalesceRef.current = true;
  }

  useEffect(() => {
    function onKey(event) {
      if (event.metaKey || event.ctrlKey) {
        if (event.key.toLowerCase() === 'z' && !typingTarget(event.target)) {
          event.preventDefault();
          if (event.shiftKey) redoRef.current();
          else undoRef.current();
        }
        return;
      }
      if (guideRef.current || creditsRef.current) {
        if (event.key === 'Escape') {
          if (creditsRef.current) setCredits(false);
          else closeGuide();
        }
        return;
      }
      if (exportingRef.current) return;
      if (typingTarget(event.target)) return;
      if (event.code === 'Space' && event.target instanceof HTMLElement && event.target.closest('button, a')) return;
      if (event.code === 'Space') {
        event.preventDefault();
        setPlaying((value) => !value);
        return;
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const step = event.shiftKey ? 1 : 1 / 24;
        seekRef.current(timeRef.current + (event.key === 'ArrowLeft' ? -step : step));
        return;
      }
      if (event.key === 'Home') {
        event.preventDefault();
        seekRef.current(0);
        return;
      }
      if (event.key === 'End') {
        event.preventDefault();
        seekRef.current(durationRef.current);
        return;
      }
      if (event.key === 'k' || event.key === 'K') {
        stageRef.current?.keyObject(timeRef.current);
        setStatus('Keyed the selected object.');
        return;
      }
      if (event.key === 'c' || event.key === 'C') {
        stageRef.current?.keyCamera(timeRef.current);
        setStatus('Keyed the camera.');
        return;
      }
      if (event.key === 'n' || event.key === 'N') {
        toggleNamesRef.current();
        return;
      }
      if (event.key === 'Delete') {
        stageRef.current?.removeSelected();
        setStatus('Removed the selected object.');
        return;
      }
      if (event.key === '?') {
        event.preventDefault();
        setGuideStep(0);
        setGuide(true);
        return;
      }
      const index = Number(event.key);
      if (index >= 1 && index <= SHOTS.length) runShotRef.current(SHOTS[index - 1]);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function closeGuide() {
    try {
      localStorage.setItem(GUIDE_KEY, '1');
    } catch {
      /* private mode */
    }
    setGuide(false);
  }

  async function startFresh() {
    if (!seedRef.current) return;
    applyProject(seedRef.current);
    historyRef.current = [JSON.stringify(seedRef.current)];
    indexRef.current = 0;
    setRestored(false);
    await clearSession();
    setStatus('Started fresh.');
  }

  function saveFile() {
    const project = collect();
    if (!project) return;
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    downloadBlob(blob, 'project.forge.json');
    setStatus('Saved project.forge.json onto this computer.');
  }

  function openFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const project = JSON.parse(String(reader.result));
        if (!project?.stage || project.version !== 1) throw new Error('That file is not a Forge project.');
        applyProject(project);
        coalesceRef.current = false;
        pushHistory(collect());
        setRestored(false);
        setStatus('Opened the project.');
        scheduleSave();
      } catch (error) {
        setStatus(error.message || 'Could not open that file.');
      }
    };
    reader.readAsText(file);
  }

  async function exportVideo() {
    const stage = stageRef.current;
    if (!stage || exporting) return;
    if (!canEncode) {
      setStatus('Export MP4 needs Chrome or Edge.');
      return;
    }
    const [baseWidth, baseHeight] = stage.aspects[aspect];
    const factor = quality === 1080 ? 1.5 : 1;
    const width = Math.round(baseWidth * factor);
    const height = Math.round(baseHeight * factor);
    const fps = 24;
    const frames = Math.max(1, Math.round(duration * fps));
    setExporting(true);
    setPlaying(false);
    try {
      if (quality === 1080 || sharpRef.current) {
        setStatus('Loading sharper maps…');
        await stage.setDetail('8k');
      }
      setStatus('Rendering frames…');
      const blob = await stage.exportClip({
        frames,
        fps,
        width,
        height,
        duration,
        onProgress: (done, total) => setStatus(`Rendering ${done} / ${total}`),
      });
      downloadBlob(blob, `forge-${aspect.replace(':', 'x')}-${quality}.mp4`);
      setStatus('MP4 downloaded onto this computer.');
      seek(timeRef.current);
    } catch (error) {
      setStatus(error.message || 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  async function useInScale() {
    const stage = stageRef.current;
    if (!stage || exporting) return;
    const [baseWidth, baseHeight] = stage.aspects[aspect];
    const factor = quality === 1080 ? 1.5 : 1;
    setStatus('Grabbing this frame…');
    try {
      if (quality === 1080 || sharpRef.current) await stage.setDetail('8k');
      const blob = await stage.captureFrame(Math.round(baseWidth * factor), Math.round(baseHeight * factor));
      const file = new File([blob], 'forge-frame.png', { type: 'image/png' });
      onUseInScale?.(file);
    } catch (error) {
      setStatus(error.message || 'Could not grab the frame');
    }
  }

  function trapGuide(event) {
    if (event.key !== 'Tab') return;
    const nodes = [...event.currentTarget.querySelectorAll('button')];
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      className="stage"
      onPointerDown={(event) => {
        if (event.target instanceof HTMLInputElement && event.target.type === 'range') beginGesture();
      }}
      onPointerUp={() => {
        coalesceRef.current = false;
      }}
    >
      <aside className="rail">
        <p className="rail-label">Project</p>
        <div className="add-grid">
          <button type="button" aria-label="New project" onClick={startFresh}>New</button>
          <button type="button" aria-label="Save project" onClick={saveFile}>Save</button>
          <button type="button" aria-label="Open project" onClick={() => fileRef.current?.click()}>Open</button>
          <button type="button" aria-label="Show the guide" onClick={() => { setGuideStep(0); setGuide(true); }}>?</button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Open a Forge project file"
          onChange={(event) => {
            openFile(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        <p className="rail-label">Add</p>
        <div className="add-grid">
          {['sphere', 'box', 'cylinder', 'ring'].map((type) => (
            <button
              key={type}
              type="button"
              aria-label={`Add ${type}`}
              onClick={() => stageRef.current?.addObject(type)}
            >
              {type[0].toUpperCase() + type.slice(1)}
            </button>
          ))}
        </div>
        <p className="rail-label">Shots</p>
        <div className="add-grid shot-grid">
          {SHOTS.map((name, index) => (
            <button
              key={name}
              type="button"
              aria-label={`Shot ${index + 1}: ${name}`}
              className={shot === name ? 'is-on' : ''}
              onClick={() => runShot(name)}
            >
              {name}
            </button>
          ))}
          <button type="button" className={names ? 'is-on' : ''} aria-label="Toggle names" aria-pressed={names} onClick={toggleNames}>
            Names
          </button>
        </div>
        <p className="rail-label">Orbits</p>
        <div className="add-grid">
          <button
            type="button"
            className={snap?.orbitMode !== 'real' ? 'is-on' : ''}
            aria-label="Cinematic orbits"
            aria-pressed={snap?.orbitMode !== 'real'}
            onClick={() => stageRef.current?.setOrbitMode('cinematic')}
          >
            Cinematic
          </button>
          <button
            type="button"
            className={snap?.orbitMode === 'real' ? 'is-on' : ''}
            aria-label="Real orbits"
            aria-pressed={snap?.orbitMode === 'real'}
            onClick={() => stageRef.current?.setOrbitMode('real')}
          >
            Real orbits
          </button>
        </div>
        <p className="rail-label">Size</p>
        <div className="add-grid">
          <button
            type="button"
            className={snap?.sizeMode !== 'true' ? 'is-on' : ''}
            aria-label="Not to scale"
            aria-pressed={snap?.sizeMode !== 'true'}
            onClick={() => stageRef.current?.setSizeMode('compressed')}
          >
            Not to scale
          </button>
          <button
            type="button"
            className={snap?.sizeMode === 'true' ? 'is-on' : ''}
            aria-label="True sizes"
            aria-pressed={snap?.sizeMode === 'true'}
            onClick={() => stageRef.current?.setSizeMode('true')}
          >
            True sizes
          </button>
        </div>
        <p className="hint">
          {snap?.sizeMode === 'true'
            ? 'True size ratios. Distances stay compressed. The Sun is drawn smaller than its real size.'
            : 'Distances and sizes are compressed.'}
        </p>
        <p className="rail-label">Scene</p>
        <ul className="object-list">
          {snap?.objects.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={item.id === snap.selectedId ? 'is-on' : ''}
                aria-label={`Select ${item.name}`}
                onClick={() => stageRef.current?.select(item.id)}
              >
                {item.name}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="ghost" aria-label="Remove selected object" onClick={() => stageRef.current?.removeSelected()} disabled={!selected}>
          Remove
        </button>
        <button type="button" className="ghost" aria-label="Show credits" onClick={() => setCredits(true)}>
          Credits
        </button>
      </aside>

      <div className="viewport-wrap">
        <canvas ref={canvasRef} className="viewport" aria-label="Solar system stage" tabIndex={-1} />
        <canvas ref={gradeRef} className={preview ? 'grade-layer' : 'grade-layer is-off'} aria-hidden="true" />
        <div className="frame-tag">{aspect} · {quality}p</div>
        {restored ? (
          <div className="restore-bar" role="status">
            <span>Last session restored.</span>
            <button type="button" onClick={startFresh}>Start fresh</button>
            <button type="button" className="ghost" onClick={() => setRestored(false)}>Keep it</button>
          </div>
        ) : null}
      </div>

      <aside className="inspector">
        <p className="rail-label">Object</p>
        {selected ? (
          <>
            {selected.name === 'Planet Nine' ? (
              <p className="hint">Artist's view. No spacecraft has imaged this body.</p>
            ) : null}
            <label className="field">
              Colour
              <input
                type="color"
                value={selected.color}
                aria-label="Colour"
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
                aria-label="Roughness"
                aria-valuemin={0.05}
                aria-valuemax={1}
                aria-valuenow={selected.roughness}
                onChange={(event) => stageRef.current?.setRoughness(Number(event.target.value))}
              />
            </label>
            <div className="row">
              <button type="button" aria-label="Key object" onClick={() => stageRef.current?.keyObject(time)}>
                Key object
              </button>
              <button type="button" className="ghost" aria-label="Clear object key" onClick={() => stageRef.current?.clearObjectKey(time)}>
                Clear key
              </button>
            </div>
          </>
        ) : (
          <p className="muted">Click an object in the view.</p>
        )}

        <p className="rail-label">Light</p>
        <p className="hint">The Sun is the main light. Key and rim are extras.</p>
        <label className="field">
          Key
          <input
            type="range"
            min="0"
            max="5"
            step="0.05"
            value={snap?.keyLight ?? 0}
            aria-label="Key light"
            aria-valuemin={0}
            aria-valuemax={5}
            aria-valuenow={snap?.keyLight ?? 0}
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
            value={snap?.rimLight ?? 0.16}
            aria-label="Rim light"
            aria-valuemin={0}
            aria-valuemax={4}
            aria-valuenow={snap?.rimLight ?? 0.16}
            onChange={(event) => stageRef.current?.setRimLight(Number(event.target.value))}
          />
        </label>
        <button type="button" aria-label="Key camera" onClick={() => stageRef.current?.keyCamera(time)}>
          Key camera
        </button>
      </aside>

      <footer className="timeline">
        <p className="shot-read">{shot} · {duration}s · {aspect} · {quality}p</p>
        <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={() => setPlaying((value) => !value)} disabled={exporting}>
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
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={Number(time.toFixed(2))}
        />
        <span className="time-read">{time.toFixed(2)}s</span>
        <label className="inline">
          Length
          <input
            type="number"
            min="1"
            max="20"
            step="1"
            value={duration}
            aria-label="Clip length in seconds"
            onChange={(event) => {
              const next = Math.min(20, Math.max(1, Number(event.target.value) || 1));
              stageRef.current?.setClipDuration(next);
              setDuration(next);
              durationRef.current = next;
              if (timeRef.current > next) seek(next);
            }}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={autoKey}
            aria-label="Auto key"
            onChange={(event) => setAutoKey(event.target.checked)}
          />
          Auto key
        </label>
        <div className="aspects" role="group" aria-label="Frame shape and resolution">
          {ASPECTS.map((item) => (
            <button key={item} type="button" className={item === aspect ? 'is-on' : ''} aria-label={`Aspect ${item}`} aria-pressed={item === aspect} onClick={() => setAspect(item)}>
              {item}
            </button>
          ))}
          {[720, 1080].map((item) => (
            <button key={item} type="button" className={item === quality ? 'is-on' : ''} aria-label={`${item}p resolution`} aria-pressed={item === quality} onClick={() => setQuality(item)}>
              {item}p
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={sharp} aria-label="Sharp maps" onChange={(event) => setSharp(event.target.checked)} />
          Sharp maps
        </label>
        <label className="check">
          <input type="checkbox" checked={preview} aria-label="Preview grade" onChange={(event) => setPreview(event.target.checked)} />
          Preview grade
        </label>
        <button type="button" aria-label="Use this frame in Scale" onClick={useInScale} disabled={exporting}>
          Use in Scale
        </button>
        <button type="button" className="accent" aria-label="Export MP4" onClick={exportVideo} disabled={exporting || !canEncode}>
          {exporting ? 'Exporting' : 'Export MP4'}
        </button>
        {canEncode ? null : <span className="warn">Export MP4 needs Chrome or Edge.</span>}
        <span className="status" role="status" aria-live="polite">{status}</span>
      </footer>

      {guide ? (
        <div className="guide" role="dialog" aria-modal="true" aria-labelledby="guide-title" onKeyDown={trapGuide}>
          <div className="guide-card">
            <p className="rail-label" id="guide-title">First look</p>
            <ol className="guide-steps">
              {STEPS.map((text, index) => (
                <li key={text} className={index === guideStep ? 'is-on' : ''}>{index + 1}. {text}</li>
              ))}
            </ol>
            <p className="hint">Space plays. Left and Right step a frame. Shift steps one second. 1 to 6 pick shots. K keys the object, C keys the camera, N toggles names. Delete removes. ? opens this guide. Command Z undoes.</p>
            <div className="row">
              <button ref={guideButtonRef} type="button" onClick={() => (guideStep < 2 ? setGuideStep((value) => value + 1) : closeGuide())}>
                {guideStep < 2 ? 'Next' : 'Done'}
              </button>
              <button type="button" className="ghost" onClick={closeGuide}>Skip</button>
            </div>
          </div>
        </div>
      ) : null}

      {credits ? (
        <div className="guide" role="dialog" aria-modal="true" aria-label="Credits" onKeyDown={trapGuide}>
          <div className="guide-card">
            <p className="rail-label">Credits</p>
            <p>Planet textures by Solar System Scope (solarsystemscope.com), CC BY 4.0, adapted. Orbital data: NASA/JPL Horizons. Made with NASA data; not endorsed by NASA.</p>
            <p className="hint">Pluto's map is a New Horizons mosaic (NASA/JHUAPL/SwRI), public domain. Planet Nine is an artist's view. Uranus and Neptune stay on the 2K maps. The 8K set loads for 1080p export or Sharp maps.</p>
            <button type="button" onClick={() => setCredits(false)}>Close</button>
          </div>
        </div>
      ) : null}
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
            aria-label={`${label} ${names[index]}`}
            value={Number.isFinite(value) ? value : 0}
            onChange={(event) => onChange(index, event.target.value)}
          />
        </label>
      ))}
    </fieldset>
  );
}
