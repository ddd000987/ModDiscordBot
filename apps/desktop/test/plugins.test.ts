import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { listInstalledPlugins } from '../src/main/plugins.ts';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdb-plugins-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('listInstalledPlugins', () => {
  it('merges valid manifests with runtime states and marks invalid manifests as failed', () => {
    const dir = makeTempDir();
    const pluginsDir = path.join(dir, 'plugins');
    fs.mkdirSync(path.join(pluginsDir, 'hello'), { recursive: true });
    fs.mkdirSync(path.join(pluginsDir, 'broken'), { recursive: true });
    fs.mkdirSync(path.join(pluginsDir, 'disabled-one'), { recursive: true });

    fs.writeFileSync(
      path.join(pluginsDir, 'hello', 'plugin.json'),
      JSON.stringify({
        id: 'hello',
        version: '1.2.3',
        apiVersion: 1,
        name: { en: 'Hello', 'zh-TW': '打招呼' },
        description: { en: 'Greets users' },
        author: 'Alice',
      }),
      'utf8',
    );

    fs.writeFileSync(
      path.join(pluginsDir, 'broken', 'plugin.json'),
      JSON.stringify({
        id: 'wrong-id',
        version: '1.0.0',
        apiVersion: 1,
        name: { en: 'Broken' },
        description: { en: 'Bad id' },
      }),
      'utf8',
    );

    fs.writeFileSync(
      path.join(pluginsDir, 'disabled-one', 'plugin.json'),
      JSON.stringify({
        id: 'disabled-one',
        version: '0.1.0',
        apiVersion: 1,
        name: { en: 'Disabled Plugin' },
        description: { en: 'Turned off in config' },
      }),
      'utf8',
    );

    fs.writeFileSync(
      path.join(dir, 'config.yml'),
      'plugins:\n  disabled-one:\n    enabled: false\n',
      'utf8',
    );

    const list = listInstalledPlugins(dir, [
      { id: 'hello', version: '1.2.3', state: 'active' },
      { id: 'disabled-one', version: '0.1.0', state: 'disabled' },
    ]);

    assert.equal(list.length, 3);

    const broken = list.find((p) => p.id === 'broken');
    assert.ok(broken);
    assert.equal(broken.state, 'failed');
    assert.equal(broken.invalidManifest, true);
    assert.match(broken.error ?? '', /must match folder name/);

    const hello = list.find((p) => p.id === 'hello');
    assert.ok(hello);
    assert.equal(hello.state, 'active');
    assert.equal(hello.enabled, true);
    assert.equal(hello.author, 'Alice');
    assert.equal(hello.name['zh-TW'], '打招呼');

    const disabledOne = list.find((p) => p.id === 'disabled-one');
    assert.ok(disabledOne);
    assert.equal(disabledOne.state, 'disabled');
    assert.equal(disabledOne.enabled, false);
  });

  it('marks plugins as disabled/failed when config.yml is corrupted', () => {
    const dir = makeTempDir();
    const pluginsDir = path.join(dir, 'plugins');
    fs.mkdirSync(path.join(pluginsDir, 'hello'), { recursive: true });
    fs.writeFileSync(
      path.join(pluginsDir, 'hello', 'plugin.json'),
      JSON.stringify({
        id: 'hello',
        version: '1.0.0',
        apiVersion: 1,
        name: { en: 'Hello' },
        description: { en: 'Greets users' },
      }),
      'utf8',
    );
    fs.writeFileSync(path.join(dir, 'config.yml'), 'plugins:\n  hello: [broken\n', 'utf8');

    const list = listInstalledPlugins(dir, []);
    assert.equal(list.length, 1);
    assert.equal(list[0].enabled, false);
    assert.equal(list[0].state, 'failed');
    assert.match(list[0].error ?? '', /invalid yaml/i);
  });

  it('exposes configSchema and stored config on listed plugins', () => {
    const dir = makeTempDir();
    const pluginsDir = path.join(dir, 'plugins');
    fs.mkdirSync(path.join(pluginsDir, 'hello'), { recursive: true });
    fs.mkdirSync(path.join(pluginsDir, 'plain'), { recursive: true });

    const schema = [
      {
        key: 'greeting',
        type: 'string',
        label: { en: 'Greeting' },
        default: 'Hello',
      },
      {
        key: 'ephemeral',
        type: 'boolean',
        label: { en: 'Ephemeral' },
        default: false,
      },
    ];

    fs.writeFileSync(
      path.join(pluginsDir, 'hello', 'plugin.json'),
      JSON.stringify({
        id: 'hello',
        version: '1.0.0',
        apiVersion: 1,
        name: { en: 'Hello' },
        description: { en: 'Greets users' },
        configSchema: schema,
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(pluginsDir, 'plain', 'plugin.json'),
      JSON.stringify({
        id: 'plain',
        version: '1.0.0',
        apiVersion: 1,
        name: { en: 'Plain' },
        description: { en: 'No schema' },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(dir, 'config.yml'),
      'plugins:\n  hello:\n    config:\n      greeting: "Yo"\n      ephemeral: true\n',
      'utf8',
    );

    const list = listInstalledPlugins(dir, []);
    const hello = list.find((p) => p.id === 'hello');
    const plain = list.find((p) => p.id === 'plain');

    assert.ok(hello);
    assert.deepEqual(hello.configSchema, schema);
    assert.deepEqual(hello.config, { greeting: 'Yo', ephemeral: true });

    assert.ok(plain);
    assert.equal(plain.configSchema, undefined);
    assert.deepEqual(plain.config, {});
  });
});
