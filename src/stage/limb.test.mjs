import assert from 'node:assert/strict';
import * as THREE from 'three';
import { angleBetween, leanForReveal, limbOffset, sunHalfAngle, visibleSun } from './limb.js';

function close(a, b, eps = 1e-4) {
  assert.ok(Math.abs(a - b) < eps, `expected ${b}, got ${a}`);
}

const planet = [8, 0.2, 1];
const sun = [0, 0, 0];
const planetRadius = 0.18;
const sunRadius = 0.62;

function measure(distance, lean) {
  const offset = limbOffset(planet, sun, distance, lean);
  const camera = [planet[0] + offset[0], planet[1] + offset[1], planet[2] + offset[2]];
  const separation = angleBetween(camera, planet, sun);
  const alpha = Math.asin(planetRadius / distance);
  const beta = sunHalfAngle(camera, sun, sunRadius);
  return visibleSun(separation, alpha, beta);
}

for (const distance of [1.5, 1.12]) {
  const hidden = measure(distance, leanForReveal(planet, sun, distance, planetRadius, sunRadius, 0));
  const peek = measure(distance, leanForReveal(planet, sun, distance, planetRadius, sunRadius, 1));
  assert.ok(hidden < 0, `sun should start hidden at ${distance} (${hidden})`);
  assert.ok(peek > 0.12 && peek < 0.34, `sun should peek at ${distance} (${peek})`);
}

const offset = limbOffset(planet, sun, 1.12, leanForReveal(planet, sun, 1.12, planetRadius, sunRadius, 1));
const spherical = new THREE.Spherical().setFromVector3(new THREE.Vector3(offset[0], offset[1], offset[2]));
const back = new THREE.Vector3().setFromSpherical(spherical);
close(back.x, offset[0]);
close(back.y, offset[1]);
close(back.z, offset[2]);

console.log('limb tests passed');
