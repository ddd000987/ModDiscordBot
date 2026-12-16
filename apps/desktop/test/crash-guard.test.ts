import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  EMPTY_STARTUP_STATE,
  evaluateCrashGuard,
  loadStartupState,
  markHealthyRun,
  recordRecentPlugins,
  removeRecentPlugin,
  saveStartupState,
} from '../src/main/crash-guard.ts';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdb-crash-guard-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('crash-guard policy', () => {
  it('disables recently changed plugins after two crashes before a healthy run', () => {
    let state = recordRecentPlugins(EMPTY_STARTUP_STATE, ['bad-plugin', 'other-plugin']);
    assert.deepEqual(state.recentPlugins, ['bad-plugin', 'other-plugin']);

    // First crash: increments crashCount, does not disable yet
    const first = evaluateCrashGuard(state);
    assert.deepEqual(first.pluginsToDisable, []);
    assert.equal(first.shouldRestartBot, false);
    assert.equal(first.nextState.crashCount, 1);

    // Second crash: disables suspects, resets state, requests bot restart
    const second = evaluateCrashGuard(first.nextState);
    assert.deepEqual(second.pluginsToDisable, ['bad-plugin', 'other-plugin']);
    assert.equal(second.shouldRestartBot, true);
    assert.deepEqual(second.nextState.recentPlugins, []);
    assert.equal(second.nextState.crashCount, 0);
  });

  it('does not disable anything when no plugins changed since last healthy run', () => {
    const first = evaluateCrashGuard(EMPTY_STARTUP_STATE);
    const second = evaluateCrashGuard(first.nextState);
    assert.deepEqual(second.pluginsToDisable, []);
    assert.equal(second.shouldRestartBot, false);
  });

  it('clears recent plugins and crash count after a healthy run', () => {
    let state = recordRecentPlugins(EMPTY_STARTUP_STATE, ['hello']);
    state = evaluateCrashGuard(state).nextState;
    assert.equal(state.crashCount, 1);

    const healthy = markHealthyRun(state, '2026-12-16T00:00:00.000Z');
    assert.deepEqual(healthy.recentPlugins, []);
    assert.equal(healthy.crashCount, 0);
    assert.equal(healthy.lastHealthyAt, '2026-12-16T00:00:00.000Z');

    const removed = removeRecentPlugin(recordRecentPlugins(healthy, ['a', 'b']), 'a');
    assert.deepEqual(removed.recentPlugins, ['b']);
  });

  it('persists and reloads startup-state.json', () => {
    const dir = makeTempDir();
    assert.deepEqual(loadStartupState(dir), EMPTY_STARTUP_STATE);

    const saved = recordRecentPlugins(EMPTY_STARTUP_STATE, ['hello']);
    saveStartupState(dir, saved);
    assert.deepEqual(loadStartupState(dir), saved);
  });
});
