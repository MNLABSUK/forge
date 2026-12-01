import * as THREE from 'three';
import { circleKeys, sampleKeys, stretchKeys, upsertKey } from './anim.js';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function close(a, b, eps = 1e-6) {
  assert(Math.abs(a - b) < eps, `expected ${b}, got ${a}`);
}

const empty = sampleKeys([], 0);
assert(empty === null, 'empty keys return null');

const keys = circleKeys(4, 1.5, 0.9, 4);
const atStart = sampleKeys(keys, 0);
close(atStart.position[0], 1.5);
close(atStart.position[2], 0);

const atQuarter = sampleKeys(keys, 1);
close(atQuarter.position[0], 0, 1e-5);
close(atQuarter.position[2], 1.5, 1e-5);
assert(Math.hypot(atQuarter.position[0] - atStart.position[0], atQuarter.position[2] - atStart.position[2]) > 1, 'moon moves');

const fast = circleKeys(8, 2, 0, 8, { turns: 2, phase: 0 });
const half = sampleKeys(fast, 2);
close(half.position[0], -2, 1e-4);
close(half.position[2], 0, 1e-4);

const replaced = upsertKey(keys, 1, {
  position: [3, 0.9, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
});
assert(replaced.length === keys.length, 'upsert replaces a key at the same time');
close(sampleKeys(replaced, 1).position[0], 3);

const stretched = stretchKeys(keys, 4, 8);
close(stretched[0].t, 0);
close(sampleKeys(stretched, 2).position[0], sampleKeys(keys, 1).position[0], 1e-5);
close(sampleKeys(stretched, 2).position[2], sampleKeys(keys, 1).position[2], 1e-5);

const spherical = new THREE.Spherical(4.2, 1.05, -0.4);
const offset = new THREE.Vector3().setFromSpherical(spherical);
const roundTrip = new THREE.Spherical().setFromVector3(offset);
close(roundTrip.radius, spherical.radius, 1e-5);
close(roundTrip.phi, spherical.phi, 1e-5);
close(roundTrip.theta, spherical.theta, 1e-5);

console.log('anim tests passed');
