import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, updateSettings } from '../src/main/settings.ts';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdb-settings-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('settings', () => {
  it('returns default settings when file is missing or corrupt', () => {
    const dir = makeTempDir();
    assert.deepEqual(loadSettings(dir), DEFAULT_SETTINGS);

    fs.writeFileSync(path.join(dir, 'app-settings.json'), '{not-json', 'utf8');
    assert.deepEqual(loadSettings(dir), DEFAULT_SETTINGS);
  });

  it('saves and reloads settings and merges partial updates', () => {
    const dir = makeTempDir();
    saveSettings(dir, {
      ...DEFAULT_SETTINGS,
      language: 'zh-TW',
      launchAtLogin: true,
      autoConnect: false,
      checkUpdates: false,
    });
    assert.deepEqual(loadSettings(dir), {
      ...DEFAULT_SETTINGS,
      language: 'zh-TW',
      launchAtLogin: true,
      autoConnect: false,
      checkUpdates: false,
    });

    const updated = updateSettings(dir, { autoConnect: true, storeTrustNoticeDismissed: true });
    assert.deepEqual(updated, {
      ...DEFAULT_SETTINGS,
      language: 'zh-TW',
      launchAtLogin: true,
      autoConnect: true,
      checkUpdates: false,
      storeTrustNoticeDismissed: true,
    });
    assert.deepEqual(loadSettings(dir), updated);
  });
});
