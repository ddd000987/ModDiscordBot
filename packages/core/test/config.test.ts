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

  it('logs a warning and returns empty config on invalid YAML', () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, 'config.yml'), 'plugins:\n  bad: [unclosed\n', 'utf8');

    const warnings: string[] = [];
    const cfg = loadConfig(dir, (msg) => warnings.push(msg));
    assert.deepEqual(cfg, { plugins: {} });
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /invalid yaml/i);
  });
});
