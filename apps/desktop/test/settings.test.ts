import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  DEFAULT_SETTINGS,
  DEFAULT_STORE_URL,
  loadSettings,
  saveSettings,
  updateSettings,
} from '../src/main/settings.ts';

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

  it('maps the legacy release-hosted store URL to the current default', () => {
    const dir = makeTempDir();
    const legacy =
      'https://github.com/ddd000987/ModDiscordBot-plugins/releases/download/store/index.json';
    saveSettings(dir, { ...DEFAULT_SETTINGS, storeUrl: legacy });
    assert.equal(loadSettings(dir).storeUrl, DEFAULT_STORE_URL);
    assert.notEqual(DEFAULT_STORE_URL, legacy);

    assert.equal(updateSettings(dir, { storeUrl: legacy }).storeUrl, DEFAULT_STORE_URL);

    const custom = 'https://example.com/my-store/index.json';
    assert.equal(updateSettings(dir, { storeUrl: custom }).storeUrl, custom);
    assert.equal(loadSettings(dir).storeUrl, custom);
  });
});
