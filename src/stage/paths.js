import { circleKeys } from '../anim.js';
import table from '../data/orbits.json' with { type: 'json' };
import { keplerPosition, radiansElements } from './kepler.js';

const YEAR_DAYS = 365.25;

// Cinematic paths are the existing circles. Real paths are Kepler ellipses from
// the saved Horizons elements, scaled so the semi-major axis matches the
// compressed display distance. The Moon keeps that display distance too:
// its true separation would sit inside the Earth mesh.
export function buildKeys(name, spec, duration, orbitMode) {
  const cinematic = orbitMode !== 'real' || name === 'Planet Nine' || !table.bodies[name];
  if (cinematic) {
    return {
      keys: circleKeys(duration, spec.distance, 0, 16, {
        turns: spec.turns,
        phase: spec.phase || 0,
      }),
      incline: spec.inclination || 0,
    };
  }

  const raw = table.bodies[name];
  const el = radiansElements(raw);
  const samples = 80;
  const turns = YEAR_DAYS / raw.periodDays;
  const scale = spec.distance / raw.a;
  const keys = [];
  for (let i = 0; i <= samples; i += 1) {
    const u = i / samples;
    const mean = el.M + u * turns * Math.PI * 2;
    const [x, y, z] = keplerPosition(el, mean);
    keys.push({
      t: u * duration,
      pose: {
        position: [x * scale, y * scale, z * scale],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
    });
  }
  return { keys, incline: 0 };
}
