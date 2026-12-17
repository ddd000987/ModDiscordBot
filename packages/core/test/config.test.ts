import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { getPluginConfig, loadConfig } from '../src/config.ts';

describe('config', () => {
  const tmpDirs: string[] = [];

  function makeTempDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moddiscordbot-cfg-'));
    tmpDirs.push(dir);
    return dir;
  }

  after(() => {
    for (const dir of tmpDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns empty config when config.yml is missing', () => {
    const dir = makeTempDir();
    const warnings: string[] = [];
    const cfg = loadConfig(dir, (msg) => warnings.push(msg));
    assert.deepEqual(cfg, { plugins: {} });
    assert.equal(warnings.length, 0);
    assert.deepEqual(getPluginConfig(cfg, 'hello'), { enabled: true, config: {} });
  });

  it('parses valid config.yml and applies enabled=true default', () => {
    const dir = makeTempDir();
    fs.writeFileSync(
      path.join(dir, 'config.yml'),
      [
        'plugins:',
        '  alpha:',
        '    enabled: false',
        '    config:',
        '      prefix: "!"',
        '  beta:',
        '    config:',
        '      count: 42',
      ].join('\n'),
      'utf8',
    );

    const warnings: string[] = [];
    const cfg = loadConfig(dir, (msg) => warnings.push(msg));
    assert.equal(warnings.length, 0);
    assert.deepEqual(getPluginConfig(cfg, 'alpha'), {
      enabled: false,
      config: { prefix: '!' },
    });
    assert.deepEqual(getPluginConfig(cfg, 'beta'), {
      enabled: true,
      config: { count: 42 },
    });
    assert.deepEqual(getPluginConfig(cfg, 'gamma'), {
      enabled: true,
      config: {},
    });
  });

  it('treats empty file and absent plugins section as valid empty config', () => {
    const emptyDir = makeTempDir();
    fs.writeFileSync(path.join(emptyDir, 'config.yml'), '   \n', 'utf8');
    const emptyCfg = loadConfig(emptyDir);
    assert.deepEqual(emptyCfg, { plugins: {} });
    assert.equal(emptyCfg.invalid, undefined);

    const noPluginsDir = makeTempDir();
    fs.writeFileSync(path.join(noPluginsDir, 'config.yml'), 'otherKey: 123\n', 'utf8');
    const noPluginsCfg = loadConfig(noPluginsDir);
    assert.deepEqual(noPluginsCfg, { plugins: {} });
    assert.equal(noPluginsCfg.invalid, undefined);
  });

  it('logs a warning and sets invalid on invalid YAML', () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, 'config.yml'), 'plugins:\n  bad: [unclosed\n', 'utf8');

    const warnings: string[] = [];
    const cfg = loadConfig(dir, (msg) => warnings.push(msg));
    assert.deepEqual(cfg.plugins, {});
    assert.equal(typeof cfg.invalid, 'string');
    assert.match(cfg.invalid ?? '', /invalid yaml/i);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /invalid yaml/i);
  });

  it('sets invalid on non-object root, non-mapping plugins, and non-ENOENT read error', () => {
    const arrayRootDir = makeTempDir();
    fs.writeFileSync(path.join(arrayRootDir, 'config.yml'), '- a\n- b\n', 'utf8');
    const arrayRootCfg = loadConfig(arrayRootDir);
    assert.deepEqual(arrayRootCfg.plugins, {});
    assert.match(arrayRootCfg.invalid ?? '', /expected an object at root/i);

    const badPluginsDir = makeTempDir();
    fs.writeFileSync(path.join(badPluginsDir, 'config.yml'), 'plugins:\n  - a\n  - b\n', 'utf8');
    const badPluginsCfg = loadConfig(badPluginsDir);
    assert.deepEqual(badPluginsCfg.plugins, {});
    assert.match(badPluginsCfg.invalid ?? '', /must be a mapping/i);

    const readErrDir = makeTempDir();
    fs.mkdirSync(path.join(readErrDir, 'config.yml'));
    const readErrCfg = loadConfig(readErrDir);
    assert.deepEqual(readErrCfg.plugins, {});
    assert.match(readErrCfg.invalid ?? '', /failed to read/i);
  });
});
