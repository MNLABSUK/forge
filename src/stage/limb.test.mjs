import assert from 'node:assert/strict';
import * as THREE from 'three';
import { angleBetween, leanFor, limbOffset } from './limb.js';

function close(a, b, eps = 1e-4) {
  assert.ok(Math.abs(a - b) < eps, `expected ${b}, got ${a}`);
}

const planet = [8, 0.2, 1];
const sun = [0, 0, 0];
const distance = 1.4;
const alpha = Math.asin(0.18 / distance);

const hiddenLean = leanFor(planet, sun, distance, alpha * 0.45);
const shownLean = leanFor(planet, sun, distance, alpha * 1.12);

function gap(lean) {
  const offset = limbOffset(planet, sun, distance, lean);
  const camera = [planet[0] + offset[0], planet[1] + offset[1], planet[2] + offset[2]];
  return angleBetween(camera, planet, sun);
}

const hidden = gap(hiddenLean);
const shown = gap(shownLean);
assert.ok(hidden < alpha, `sun should start behind the planet (${hidden} vs ${alpha})`);
assert.ok(shown > alpha, `sun should clear the limb (${shown} vs ${alpha})`);
assert.ok(shown < alpha + 0.08, `sun should stay on the limb (${shown})`);

const offset = limbOffset(planet, sun, distance, shownLean);
const spherical = new THREE.Spherical().setFromVector3(new THREE.Vector3(offset[0], offset[1], offset[2]));
const back = new THREE.Vector3().setFromSpherical(spherical);
close(back.x, offset[0]);
close(back.y, offset[1]);
close(back.z, offset[2]);

console.log('limb tests passed');
