import assert from 'node:assert/strict';
import { add, clamp } from './src/math.js';
import { sum, mean } from './src/stats.js';

assert.equal(add(2, 3), 5);
assert.equal(sum([1, 2, 3]), 6);
assert.equal(mean([2, 4]), 3);
assert.equal(clamp(5, 0, 10), 5);
assert.equal(clamp(-1, 0, 10), 0);
assert.equal(clamp(11, 0, 10), 10);
console.log('all tests passed');
