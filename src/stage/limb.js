// Offset from a planet to a camera that looks back toward the Sun.
// The caller turns this vector into OrbitControls spherical values.
// lean 0 sits on the far side of the planet, so the Sun is hidden behind it.
// A larger lean slides sideways until the Sun reaches the limb.

const LIFT = 0.045;

function length(v) {
  return Math.hypot(v[0], v[1], v[2]);
}

function scale(v, s) {
  return [v[0] * s, v[1] * s, v[2] * s];
}

function add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function unit(v) {
  const len = length(v) || 1;
  return scale(v, 1 / len);
}

export function angleBetween(origin, a, b) {
  const va = unit([a[0] - origin[0], a[1] - origin[1], a[2] - origin[2]]);
  const vb = unit([b[0] - origin[0], b[1] - origin[1], b[2] - origin[2]]);
  const dot = Math.min(1, Math.max(-1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
  return Math.acos(dot);
}

export function limbOffset(planet, sun, distance, lean) {
  const toSun = unit([sun[0] - planet[0], sun[1] - planet[1], sun[2] - planet[2]]);
  let side = [-toSun[2], 0, toSun[0]];
  if (length(side) < 1e-6) side = [0, -toSun[2], toSun[1]];
  side = unit(side);
  const away = scale(toSun, -1);
  const c = Math.cos(lean);
  const s = Math.sin(lean);
  const dir = unit(add(scale(away, c), add(scale(side, s), [0, LIFT, 0])));
  return scale(dir, distance);
}

export function sunHalfAngle(camera, sun, sunRadius) {
  const dist = Math.hypot(sun[0] - camera[0], sun[1] - camera[1], sun[2] - camera[2]);
  return Math.asin(Math.min(0.92, sunRadius / Math.max(dist, sunRadius + 1e-4)));
}

// reveal 0 hides the whole Sun disk behind the planet.
// reveal 1 lets a thin slice of that disk clear the limb.
export function limbSeparation(alpha, beta, reveal) {
  const margin = Math.max(0.01, beta * 0.25);
  const hidden = alpha - beta - margin;
  const peek = alpha - beta * 0.6;
  const t = Math.min(1, Math.max(0, reveal));
  return hidden + (peek - hidden) * t;
}

export function visibleSun(separation, alpha, beta) {
  return (separation + beta - alpha) / (2 * beta);
}

export function leanForReveal(planet, sun, distance, planetRadius, sunRadius, reveal) {
  const alpha = Math.asin(Math.min(0.9, planetRadius / Math.max(distance, planetRadius + 1e-4)));
  let lo = 0;
  let hi = 1.15;
  for (let step = 0; step < 24; step += 1) {
    const mid = (lo + hi) / 2;
    const offset = limbOffset(planet, sun, distance, mid);
    const camera = add(planet, offset);
    const separation = angleBetween(camera, planet, sun);
    const beta = sunHalfAngle(camera, sun, sunRadius);
    if (separation < limbSeparation(alpha, beta, reveal)) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
