import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { Context } from 'cordis';
import { API_VERSION } from '@moddiscordbot/sdk';
import type { AppConfig } from '../src/config.ts';
import { PluginLoader, satisfiesVersion } from '../src/loader.ts';

function writePlugin(
  pluginsDir: string,
  id: string,
  manifestOverrides: Record<string, unknown>,
  entryCode: string,
): void {
  const dir = path.join(pluginsDir, id);
  fs.mkdirSync(dir, { recursive: true });
  const manifest: Record<string, unknown> = {
    id,
    version: '1.0.0',
    apiVersion: API_VERSION,
    name: { en: id },
    description: { en: `${id} plugin` },
    ...manifestOverrides,
  };
  fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify(manifest, null, 2), 'utf8');
  const main = typeof manifest.main === 'string' ? manifest.main : 'index.js';
  const entryPath = path.join(dir, main);
  fs.mkdirSync(path.dirname(entryPath), { recursive: true });
  fs.writeFileSync(entryPath, entryCode, 'utf8');
}

describe('satisfiesVersion', () => {
  it('supports *, exact, and ^x.y.z ranges', () => {
    assert.equal(satisfiesVersion('1.2.3', '*'), true);
    assert.equal(satisfiesVersion('1.2.3', '1.2.3'), true);
    assert.equal(satisfiesVersion('1.2.4', '1.2.3'), false);
    assert.equal(satisfiesVersion('1.5.0', '^1.2.3'), true);
    assert.equal(satisfiesVersion('1.2.2', '^1.2.3'), false);
    assert.equal(satisfiesVersion('2.0.0', '^1.2.3'), false);
    assert.equal(satisfiesVersion('0.2.5', '^0.2.3'), true);
    assert.equal(satisfiesVersion('0.3.0', '^0.2.3'), false);
    assert.equal(satisfiesVersion('0.0.3', '^0.0.3'), true);
    assert.equal(satisfiesVersion('0.0.4', '^0.0.3'), false);
  });
});

describe('PluginLoader', () => {
  const tmpDirs: string[] = [];

  function makeTempPluginsDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moddiscordbot-loader-'));
    tmpDirs.push(dir);
    return dir;
  }

  after(() => {
    for (const dir of tmpDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('loads plugins in topological dependency order and collects intents/permissions', async () => {
    const pluginsDir = makeTempPluginsDir();
    const loadOrder: string[] = [];
    const ctx = new Context();
    ctx.provide('testOrder' as never, loadOrder as never);

    writePlugin(
      pluginsDir,
      'plugin-b',
      {
        version: '1.2.0',
        dependencies: { 'plugin-a': '^1.0.0' },
        intents: ['GuildMessages', 'Guilds'],
        permissions: ['ManageMessages'],
      },
      `export default {
        name: 'plugin-b',
        apply(ctx, config) {
          ctx.get('testOrder').push('b:' + (config.tag ?? ''));
        },
      };`,
    );

    writePlugin(
      pluginsDir,
      'plugin-a',
      {
        version: '1.3.0',
        intents: ['Guilds'],
        permissions: ['SendMessages'],
      },
      `export default {
        name: 'plugin-a',
        apply(ctx) {
          ctx.get('testOrder').push('a');
        },
      };`,
    );

    const config: AppConfig = {
      plugins: {
        'plugin-b': { config: { tag: 'ok' } },
      },
    };

    const loader = new PluginLoader(ctx, pluginsDir, config);
    loader.scan();

    assert.deepEqual(loader.intents().sort(), ['GuildMessages', 'Guilds']);
    assert.deepEqual(loader.permissions().sort(), ['ManageMessages', 'SendMessages']);

    const list = await loader.loadAll();
    assert.deepEqual(loadOrder, ['a', 'b:ok']);
    assert.equal(list.find((p) => p.id === 'plugin-a')?.state, 'active');
    assert.equal(list.find((p) => p.id === 'plugin-b')?.state, 'active');

    await loader.unloadAll();
  });

  it('marks missing dependencies, incompatible versions, and cycles as failed', async () => {
    const pluginsDir = makeTempPluginsDir();
    const ctx = new Context();

    writePlugin(
      pluginsDir,
      'needs-missing',
      { dependencies: { ghost: '*' } },
      `export default { name: 'needs-missing', apply() {} };`,
    );

    writePlugin(
      pluginsDir,
      'base',
      { version: '1.0.0' },
      `export default { name: 'base', apply() {} };`,
    );

    writePlugin(
      pluginsDir,
      'needs-v2',
      { dependencies: { base: '^2.0.0' } },
      `export default { name: 'needs-v2', apply() {} };`,
    );

    writePlugin(
      pluginsDir,
      'cyc-a',
      { dependencies: { 'cyc-b': '*' } },
      `export default { name: 'cyc-a', apply() {} };`,
    );

    writePlugin(
      pluginsDir,
      'cyc-b',
      { dependencies: { 'cyc-a': '*' } },
      `export default { name: 'cyc-b', apply() {} };`,
    );

    const loader = new PluginLoader(ctx, pluginsDir, { plugins: {} });
    loader.scan();
    const list = await loader.loadAll();

    const byId = new Map(list.map((p) => [p.id, p]));
    assert.equal(byId.get('base')?.state, 'active');
    assert.equal(byId.get('needs-missing')?.state, 'failed');
    assert.match(byId.get('needs-missing')?.error ?? '', /missing dependency: ghost/);

    assert.equal(byId.get('needs-v2')?.state, 'failed');
    assert.match(byId.get('needs-v2')?.error ?? '', /incompatible dependency: base/);

    assert.equal(byId.get('cyc-a')?.state, 'failed');
    assert.equal(byId.get('cyc-b')?.state, 'failed');
    assert.match(byId.get('cyc-a')?.error ?? '', /circular/i);

    await loader.unloadAll();
  });

  it('does not import disabled plugins', async () => {
    const pluginsDir = makeTempPluginsDir();
    const ctx = new Context();

    writePlugin(
      pluginsDir,
      'disabled-one',
      {},
      `throw new Error('disabled plugin must not be imported');`,
    );

    const loader = new PluginLoader(ctx, pluginsDir, {
      plugins: { 'disabled-one': { enabled: false } },
    });
    loader.scan();
    const list = await loader.loadAll();

    assert.deepEqual(list, [{ id: 'disabled-one', version: '1.0.0', state: 'disabled' }]);
  });

  it('isolates plugins whose apply throws so other plugins still load', async () => {
    const pluginsDir = makeTempPluginsDir();
    const ctx = new Context();
    let disposed = false;
    ctx.provide('onDispose' as never, (() => {
      disposed = true;
    }) as never);

    writePlugin(
      pluginsDir,
      'broken-apply',
      {},
      `export default {
        name: 'broken-apply',
        apply() {
          throw new Error('boom from apply');
        },
      };`,
    );

    writePlugin(
      pluginsDir,
      'healthy',
      {},
      `export default {
        name: 'healthy',
        apply(ctx) {
          ctx.effect(() => () => {
            ctx.get('onDispose')();
          });
        },
      };`,
    );

    const loader = new PluginLoader(ctx, pluginsDir, { plugins: {} });
    loader.scan();
    const list = await loader.loadAll();

    const byId = new Map(list.map((p) => [p.id, p]));
    assert.equal(byId.get('broken-apply')?.state, 'failed');
    assert.match(byId.get('broken-apply')?.error ?? '', /boom from apply/);
    assert.equal(byId.get('healthy')?.state, 'active');

    await loader.unloadAll();
    assert.equal(disposed, true);
  });

  it('marks dependent plugins as failed and skips importing them when a dependency fails to load', async () => {
    const pluginsDir = makeTempPluginsDir();
    const ctx = new Context();
    const warnings: string[] = [];
    const logger = {
      log() {},
      debug() {},
      info() {},
      warn(_scope: string, message: string) {
        warnings.push(message);
      },
      error() {},
      close() {},
    };

    writePlugin(
      pluginsDir,
      'base-throws',
      { version: '1.0.0' },
      `export default {
        name: 'base-throws',
        apply() {
          throw new Error('base boom');
        },
      };`,
    );

    writePlugin(
      pluginsDir,
      'addon-of-throws',
      { version: '1.0.0', dependencies: { 'base-throws': '^1.0.0' } },
      `throw new Error('addon-of-throws must not be imported');`,
    );

    writePlugin(
      pluginsDir,
      'base-bad-export',
      { version: '1.0.0' },
      `export default { invalid: true };`,
    );

    writePlugin(
      pluginsDir,
      'addon-of-bad-export',
      { version: '1.0.0', dependencies: { 'base-bad-export': '*' } },
      `throw new Error('addon-of-bad-export must not be imported');`,
    );

    const loader = new PluginLoader(ctx, pluginsDir, { plugins: {} }, logger);
    loader.scan();
    const list = await loader.loadAll();

    const byId = new Map(list.map((p) => [p.id, p]));
    assert.equal(byId.get('base-throws')?.state, 'failed');
    assert.equal(byId.get('addon-of-throws')?.state, 'failed');
    assert.equal(byId.get('addon-of-throws')?.error, 'dependency failed: base-throws');

    assert.equal(byId.get('base-bad-export')?.state, 'failed');
    assert.equal(byId.get('addon-of-bad-export')?.state, 'failed');
    assert.equal(byId.get('addon-of-bad-export')?.error, 'dependency failed: base-bad-export');

    assert.ok(warnings.some((w) => w.includes('dependency failed: base-throws')));
    assert.ok(warnings.some((w) => w.includes('dependency failed: base-bad-export')));

    await loader.unloadAll();
  });

  it('skips importing all plugins in safe mode and lists them as disabled', async () => {
    const pluginsDir = makeTempPluginsDir();
    const ctx = new Context();

    writePlugin(
      pluginsDir,
      'alpha',
      { version: '1.2.3', intents: ['Guilds'], permissions: ['SendMessages'] },
      `throw new Error('alpha must not be imported in safe mode');`,
    );
    writePlugin(
      pluginsDir,
      'beta',
      { version: '2.0.0' },
      `throw new Error('beta must not be imported in safe mode');`,
    );

    const prevEnv = process.env.MODDISCORDBOT_SAFE_MODE;
    process.env.MODDISCORDBOT_SAFE_MODE = '1';
    try {
      const loader = new PluginLoader(ctx, pluginsDir, { plugins: {} });
      loader.scan();
      assert.deepEqual(loader.intents(), []);
      assert.deepEqual(loader.permissions(), []);

      const list = await loader.loadAll();
      assert.deepEqual(list, [
        { id: 'alpha', version: '1.2.3', state: 'disabled', error: 'safe mode' },
        { id: 'beta', version: '2.0.0', state: 'disabled', error: 'safe mode' },
      ]);
    } finally {
      if (prevEnv === undefined) {
        delete process.env.MODDISCORDBOT_SAFE_MODE;
      } else {
        process.env.MODDISCORDBOT_SAFE_MODE = prevEnv;
      }
    }
  });
});
