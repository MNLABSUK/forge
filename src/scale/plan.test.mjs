import assert from 'node:assert/strict';
import { MAX_OUTPUT_EDGE, outputPlan } from './plan.js';

const hd = outputPlan(1920, 1080, 2);
assert.equal(hd.reduced, false);
assert.equal(hd.inputWidth, 1920);
assert.equal(hd.inputHeight, 1080);
assert.equal(hd.outputWidth, 3840);
assert.equal(hd.outputHeight, 2160);

const four = outputPlan(1920, 1080, 4);
assert.equal(four.reduced, true);
assert.ok(Math.max(four.outputWidth, four.outputHeight) <= MAX_OUTPUT_EDGE);
assert.equal(four.outputWidth, four.inputWidth * 4);
assert.equal(four.outputHeight, four.inputHeight * 4);
assert.equal(Math.max(four.outputWidth, four.outputHeight), 4096);

const thumb = outputPlan(64, 64, 2);
assert.equal(thumb.reduced, false);
assert.equal(thumb.outputWidth, 128);
assert.equal(thumb.outputHeight, 128);

console.log('plan tests passed');
