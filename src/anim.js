// Pose sampling for Stage. Rotations are radians. This file does not own a camera frame.

export function clonePose(pose) {
  return {
    position: pose.position.slice(),
    rotation: pose.rotation.slice(),
    scale: pose.scale.slice(),
  };
}

function lerp(a, b, u) {
  return a + (b - a) * u;
}

function lerpTuple(a, b, u) {
  return a.map((value, index) => lerp(value, b[index], u));
}

export function sampleKeys(keys, t) {
  if (!keys || keys.length === 0) return null;
  if (t <= keys[0].t) return clonePose(keys[0].pose);
  const last = keys[keys.length - 1];
  if (t >= last.t) return clonePose(last.pose);
  let index = 0;
  while (index < keys.length - 1 && keys[index + 1].t < t) index += 1;
  const a = keys[index];
  const b = keys[index + 1];
  const span = b.t - a.t;
  const u = span === 0 ? 0 : (t - a.t) / span;
  return {
    position: lerpTuple(a.pose.position, b.pose.position, u),
    rotation: lerpTuple(a.pose.rotation, b.pose.rotation, u),
    scale: lerpTuple(a.pose.scale, b.pose.scale, u),
  };
}

export function upsertKey(keys, t, pose) {
  const next = (keys || []).filter((key) => Math.abs(key.t - t) > 1e-3);
  next.push({ t, pose: clonePose(pose) });
  next.sort((a, b) => a.t - b.t);
  return next;
}

export function removeKey(keys, t) {
  return (keys || []).filter((key) => Math.abs(key.t - t) > 1e-3);
}

// Object path on the local XZ plane, y-up. Not a camera or character frame.
export function circleKeys(duration, radius, y, segments = 8, options = {}) {
  const turns = options.turns ?? 1;
  const phase = options.phase ?? 0;
  const scale = options.scale ?? [1, 1, 1];
  const spinTurns = options.spinTurns ?? 0;
  const count = Math.max(segments, Math.ceil(segments * Math.max(turns, 0.25)));
  const keys = [];
  for (let i = 0; i <= count; i += 1) {
    const u = i / count;
    const angle = phase + u * turns * Math.PI * 2;
    keys.push({
      t: u * duration,
      pose: {
        position: [Math.cos(angle) * radius, y, Math.sin(angle) * radius],
        rotation: [0, u * spinTurns * Math.PI * 2, 0],
        scale: scale.slice(),
      },
    });
  }
  return keys;
}

export function stretchKeys(keys, fromDuration, toDuration) {
  if (!keys || keys.length === 0 || !(fromDuration > 0)) return keys || [];
  const scale = toDuration / fromDuration;
  return keys.map((key) => {
    if (key.pose.target) {
      return {
        t: key.t * scale,
        pose: { ...key.pose, target: key.pose.target.slice() },
      };
    }
    return { t: key.t * scale, pose: clonePose(key.pose) };
  });
}

export function sampleCameraKeys(keys, t) {
  if (!keys || keys.length === 0) return null;
  if (t <= keys[0].t) return { ...keys[0].pose, target: keys[0].pose.target.slice() };
  const last = keys[keys.length - 1];
  if (t >= last.t) return { ...last.pose, target: last.pose.target.slice() };
  let index = 0;
  while (index < keys.length - 1 && keys[index + 1].t < t) index += 1;
  const a = keys[index];
  const b = keys[index + 1];
  const span = b.t - a.t;
  const u = span === 0 ? 0 : (t - a.t) / span;
  return {
    radius: lerp(a.pose.radius, b.pose.radius, u),
    phi: lerp(a.pose.phi, b.pose.phi, u),
    theta: lerp(a.pose.theta, b.pose.theta, u),
    target: lerpTuple(a.pose.target, b.pose.target, u),
  };
}
