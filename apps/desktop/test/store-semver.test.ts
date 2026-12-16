import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  compareSemver,
  isNewerVersion,
  isValidSemver,
  satisfiesRange,
} from '../src/main/store/semver.ts';

describe('store semver utilities', () => {
  it('validates and compares x.y.z versions', () => {
    assert.equal(isValidSemver('0.1.0'), true);
    assert.equal(isValidSemver('12.34.56'), true);
    assert.equal(isValidSemver('1.2'), false);
    assert.equal(isValidSemver('v1.2.3'), false);

    assert.equal(compareSemver('1.0.0', '1.0.0'), 0);
    assert.equal(compareSemver('0.9.9', '1.0.0'), -1);
    assert.equal(compareSemver('1.2.0', '1.1.9'), 1);
    assert.equal(compareSemver('1.2.10', '1.2.2'), 1);

    assert.equal(isNewerVersion('1.1.0', '1.0.0'), true);
    assert.equal(isNewerVersion('1.0.0', '1.0.0'), false);
    assert.equal(isNewerVersion('0.9.0', '1.0.0'), false);
  });

  it('checks exact, caret, and wildcard ranges', () => {
    assert.equal(satisfiesRange('1.2.3', '*'), true);
    assert.equal(satisfiesRange('1.2.3', '1.2.3'), true);
    assert.equal(satisfiesRange('1.2.4', '1.2.3'), false);

    assert.equal(satisfiesRange('1.2.3', '^1.2.3'), true);
    assert.equal(satisfiesRange('1.9.0', '^1.2.3'), true);
    assert.equal(satisfiesRange('1.2.2', '^1.2.3'), false);
    assert.equal(satisfiesRange('2.0.0', '^1.2.3'), false);

    assert.equal(satisfiesRange('0.2.5', '^0.2.3'), true);
    assert.equal(satisfiesRange('0.3.0', '^0.2.3'), false);
    assert.equal(satisfiesRange('0.0.3', '^0.0.3'), true);
    assert.equal(satisfiesRange('0.0.4', '^0.0.3'), false);
  });
});
