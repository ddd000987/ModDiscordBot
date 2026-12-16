import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { loadConfig } from '@moddiscordbot/core';
import { setPluginEnabledInConfig } from '../src/main/config-editor.ts';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdb-config-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('config-editor', () => {
  it('toggles plugins.<id>.enabled while keeping comments and other keys', () => {
    const dir = makeTempDir();
    const initialYaml = [
      '# Top-level comment',
      'customSetting: 42',
      'plugins:',
      '  # Greeting plugin config',
      '  hello:',
      '    enabled: true',
      '    config:',
      '      greeting: "hi"',
      '  other:',
      '    enabled: false',
      '',
    ].join('\n');

    fs.writeFileSync(path.join(dir, 'config.yml'), initialYaml, 'utf8');

    setPluginEnabledInConfig(dir, 'hello', false);

    const updated = fs.readFileSync(path.join(dir, 'config.yml'), 'utf8');
    assert.match(updated, /# Top-level comment/);
    assert.match(updated, /# Greeting plugin config/);
    assert.match(updated, /customSetting:\s*42/);

    const parsed = loadConfig(dir);
    assert.equal(parsed.plugins.hello?.enabled, false);
    assert.deepEqual(parsed.plugins.hello?.config, { greeting: 'hi' });
    assert.equal(parsed.plugins.other?.enabled, false);
  });

  it('creates config.yml when missing', () => {
    const dir = makeTempDir();
    setPluginEnabledInConfig(dir, 'welcome', false);

    const parsed = loadConfig(dir);
    assert.equal(parsed.plugins.welcome?.enabled, false);
  });
});
