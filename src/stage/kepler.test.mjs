import assert from 'node:assert/strict';
import { keplerPosition } from './kepler.js';

const round = { a: 1, e: 0, i: 0, Omega: 0, w: 0 };

const start = keplerPosition(round, 0);
assert.ok(Math.abs(start[0] - 1) < 1e-9 && Math.abs(start[1]) < 1e-9 && Math.abs(start[2]) < 1e-9, start);

const quarter = keplerPosition(round, Math.PI / 2);
assert.ok(Math.abs(quarter[0]) < 1e-9 && Math.abs(quarter[1]) < 1e-9 && Math.abs(quarter[2] + 1) < 1e-9, quarter);

const polar = keplerPosition({ ...round, i: Math.PI / 2 }, Math.PI / 2);
assert.ok(Math.abs(polar[0]) < 1e-9 && Math.abs(polar[1] - 1) < 1e-9 && Math.abs(polar[2]) < 1e-9, polar);

console.log('kepler ok');
