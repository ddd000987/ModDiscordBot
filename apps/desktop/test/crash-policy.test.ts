import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CRASH_RESTART_DELAY_MS, CRASH_WINDOW_MS, CrashPolicy } from '../src/main/crash-policy.ts';

describe('CrashPolicy', () => {
  it('auto-restarts once after 3s, then stops if crashing again within 60s', () => {
    const policy = new CrashPolicy();

    const first = policy.onCrash(10_000);
    assert.deepEqual(first, { shouldRestart: true, delayMs: CRASH_RESTART_DELAY_MS });

    const second = policy.onCrash(10_000 + 30_000);
    assert.deepEqual(second, { shouldRestart: false, delayMs: 0 });
  });

  it('allows auto-restart again after 60s or after manual reset', () => {
    const policy = new CrashPolicy();

    assert.equal(policy.onCrash(10_000).shouldRestart, true);
    assert.equal(policy.onCrash(10_000 + CRASH_WINDOW_MS + 1).shouldRestart, true);

    assert.equal(policy.onCrash(10_000 + CRASH_WINDOW_MS + 5_000).shouldRestart, false);
    policy.reset();
    assert.equal(policy.onCrash(10_000 + CRASH_WINDOW_MS + 6_000).shouldRestart, true);
  });
});
