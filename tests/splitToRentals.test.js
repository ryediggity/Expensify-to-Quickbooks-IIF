import test from 'node:test';
import assert from 'node:assert/strict';

// Adjust the import path if generateIif.js lives elsewhere
import { splitIntoThirds } from '../src/generateIif.js';

test('Split to Rentals: $100.00 splits deterministically', () => {
  const result = splitIntoThirds(100.00);
  assert.deepEqual(result, [33.34, 33.33, 33.33]);
});

test('Split to Rentals: $10.01 splits deterministically', () => {
  const result = splitIntoThirds(10.01);
  assert.deepEqual(result, [3.34, 3.34, 3.33]);
});

test('Split to Rentals: penny conservation ($0.02)', () => {
  const result = splitIntoThirds(0.02);
  assert.deepEqual(result, [0.01, 0.01, 0.00]);
});

test('Split to Rentals: handles negative amounts safely', () => {
  const result = splitIntoThirds(-100.00);
  assert.deepEqual(result, [33.34, 33.33, 33.33]);
});

test('Split to Rentals: sum of splits equals original absolute amount', () => {
  const amount = 47.89;
  const splits = splitIntoThirds(amount);
  const sum = splits.reduce((a, b) => a + b, 0);
  assert.equal(sum, Math.abs(amount));
});
