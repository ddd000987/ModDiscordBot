import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { loadConfig } from '@moddiscordbot/core';
import {
  removePluginFromConfig,
  setPluginConfigInConfig,
  setPluginEnabledInConfig,
} from '../src/main/config-editor.ts';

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
    const files = fs.readdirSync(dir);
    assert.deepEqual(files, ['config.yml']);
  });

  it('allows editing an empty config.yml', () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, 'config.yml'), '   \n', 'utf8');

    setPluginEnabledInConfig(dir, 'welcome', false);
    assert.equal(loadConfig(dir).plugins.welcome?.enabled, false);

    removePluginFromConfig(dir, 'welcome');
    assert.equal(loadConfig(dir).plugins.welcome, undefined);
  });

  it('throws and preserves file when config.yml has invalid YAML or non-map root', () => {
    const badYamlDir = makeTempDir();
    const badYaml = 'plugins:\n  hello: [unclosed\n';
    const badYamlPath = path.join(badYamlDir, 'config.yml');
    fs.writeFileSync(badYamlPath, badYaml, 'utf8');

    assert.throws(() => setPluginEnabledInConfig(badYamlDir, 'hello', true), /invalid yaml/i);
    assert.throws(() => removePluginFromConfig(badYamlDir, 'hello'), /invalid yaml/i);
    assert.equal(fs.readFileSync(badYamlPath, 'utf8'), badYaml);

    const seqRootDir = makeTempDir();
    const seqRoot = '- item1\n- item2\n';
    const seqRootPath = path.join(seqRootDir, 'config.yml');
    fs.writeFileSync(seqRootPath, seqRoot, 'utf8');

    assert.throws(() => setPluginEnabledInConfig(seqRootDir, 'hello', true), /mapping/i);
    assert.throws(() => removePluginFromConfig(seqRootDir, 'hello'), /mapping/i);
    assert.equal(fs.readFileSync(seqRootPath, 'utf8'), seqRoot);
  });

  it('sets and deletes plugin config keys while preserving comments, enabled, and untouched keys', () => {
    const dir = makeTempDir();
    const initialYaml = [
      '# Top comment',
      'plugins:',
      '  # Hello plugin',
      '  hello:',
      '    enabled: false',
      '    config:',
      '      greeting: "hi"',
      '      ephemeral: true',
      '      untouched: "keep-me"',
      '',
    ].join('\n');
    fs.writeFileSync(path.join(dir, 'config.yml'), initialYaml, 'utf8');

    setPluginConfigInConfig(dir, 'hello', {
      greeting: 'Hey',
      ephemeral: null,
      count: 3,
    });

    const updated = fs.readFileSync(path.join(dir, 'config.yml'), 'utf8');
    assert.match(updated, /# Top comment/);
    assert.match(updated, /# Hello plugin/);

    const parsed = loadConfig(dir);
    assert.equal(parsed.plugins.hello?.enabled, false);
    assert.deepEqual(parsed.plugins.hello?.config, {
      greeting: 'Hey',
      untouched: 'keep-me',
      count: 3,
    });
  });
});
