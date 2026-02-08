import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('Intentional failure', () => {
  it('should fail on purpose', () => {
    assert.strictEqual(1, 2, 'This test is supposed to fail');
  });
});