import test from 'node:test';
import assert from 'node:assert/strict';
import { comparePractice } from '../src/utils/sessionPractice.js';
const items = (letter, hits, misses) => [...Array(hits).fill({ letter, hit: true }), ...Array(misses).fill({ letter, hit: false })];
test('requires two exposures of every selected letter in each half', () => {
    assert.equal(comparePractice(['A', 'B'], [...items('A', 2, 0), ...items('B', 1, 0)], [...items('A', 2, 0), ...items('B', 2, 0)]), null);
    assert.equal(comparePractice([], [], []), null);
});
test('weights letters equally despite unequal exposure counts', () => {
    const result = comparePractice(['A', 'B'], [...items('A', 8, 0), ...items('B', 0, 2)], [...items('A', 1, 1), ...items('B', 1, 1)]);
    assert.deepEqual(result, { first: 0.5, second: 0.5 });
});
test('recognizes improvement for the same letters', () => {
    const result = comparePractice(['A', 'B'], [...items('A', 0, 2), ...items('B', 1, 1)], [...items('A', 2, 0), ...items('B', 2, 0)]);
    assert.ok(result.second > result.first);
});
