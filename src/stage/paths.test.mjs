import assert from 'node:assert/strict';
import { buildKeys } from './paths.js';

const mercury = { distance: 1.25, turns: 4, phase: 0.4, inclination: 0.12 };
const real = buildKeys('Mercury', mercury, 8, 'real');
const lift = Math.max(...real.keys.map((key) => Math.abs(key.pose.position[1])));
assert.equal(real.incline, 0);
assert.ok(lift > 0.08, `mercury inclination was flat: ${lift}`);

const radii = real.keys.map((key) => {
  const [x, y, z] = key.pose.position;
  return Math.hypot(x, y, z);
});
const mean = radii.reduce((sum, value) => sum + value, 0) / radii.length;
assert.ok(Math.abs(mean - 1.25) < 0.08, mean);

const cinematic = buildKeys('Mercury', mercury, 8, 'cinematic');
assert.equal(cinematic.incline, 0.12);

const nine = buildKeys('Planet Nine', { distance: 8.45, turns: 0.1, phase: 4.2, inclination: 0.28 }, 8, 'real');
assert.equal(nine.incline, 0.28);

console.log('paths ok');
