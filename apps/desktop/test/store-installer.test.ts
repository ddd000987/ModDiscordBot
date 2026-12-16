import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { loadConfig } from '@moddiscordbot/core';
import { API_VERSION } from '@moddiscordbot/sdk';
import type { StoreCatalog, StorePluginEntry } from '../src/shared/types.ts';
import { validateCatalog } from '../src/main/store/catalog.ts';
import { StoreError } from '../src/main/store/errors.ts';
import { PluginInstaller, resolveInstallPlan } from '../src/main/store/installer.ts';

const FIXTURES_DIR = path.resolve(import.meta.dirname, 'fixtures');
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdb-installer-'));
  tempDirs.push(dir);
  return dir;
}

function makeEntry(overrides: Partial<StorePluginEntry> & { id: string }): StorePluginEntry {
  return {
    version: '1.0.0',
    apiVersion: API_VERSION,
    name: { en: overrides.id },
    description: { en: `${overrides.id} desc` },
    size: 100,
    sha256: 'a'.repeat(64),
    url: `https://example.com/${overrides.id}.zip`,
    ...overrides,
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('resolveInstallPlan', () => {
  it('resolves transitive dependencies in topological order and skips satisfied installed ones', () => {
    const catalog: StoreCatalog = {
      schemaVersion: 1,
      generatedAt: '2026-01-01T00:00:00Z',
      plugins: [
        makeEntry({ id: 'core-lib', version: '1.2.0' }),
        makeEntry({ id: 'already-ok', version: '1.0.0' }),
        makeEntry({ id: 'mid', version: '1.0.0', dependencies: { 'core-lib': '^1.0.0', 'already-ok': '^1.0.0' } }),
        makeEntry({ id: 'app', version: '1.0.0', dependencies: { mid: '^1.0.0' } }),
      ],
    };

    const installed = new Map([['already-ok', { version: '1.0.0' }]]);
    const plan = resolveInstallPlan('app', catalog, installed);
    assert.deepEqual(
      plan.map((p) => p.id),
      ['core-lib', 'mid', 'app'],
    );
  });

  it('rejects circular dependencies', () => {
    const catalog: StoreCatalog = {
      schemaVersion: 1,
      generatedAt: '2026-01-01T00:00:00Z',
      plugins: [
        makeEntry({ id: 'a', dependencies: { b: '*' } }),
        makeEntry({ id: 'b', dependencies: { a: '*' } }),
      ],
    };

    assert.throws(
      () => resolveInstallPlan('a', catalog, new Map()),
      (err: unknown) => err instanceof StoreError && err.code === 'CYCLE',
    );
  });

  it('refuses plugins requiring a different apiVersion', () => {
    const catalog: StoreCatalog = {
      schemaVersion: 1,
      generatedAt: '2026-01-01T00:00:00Z',
      plugins: [makeEntry({ id: 'future', apiVersion: API_VERSION + 1 })],
    };

    assert.throws(
      () => resolveInstallPlan('future', catalog, new Map()),
      (err: unknown) => err instanceof StoreError && err.code === 'API_INCOMPATIBLE',
    );
  });
});

describe('PluginInstaller', () => {
  it('installs and removes real hello-0.1.0.zip fixture while preserving plugin-data', async () => {
    const dir = makeTempDir();
    const realIndex = validateCatalog(
      JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, 'index.json'), 'utf8')),
    );
    const helloZip = fs.readFileSync(path.join(FIXTURES_DIR, 'hello-0.1.0.zip'));

    // Pre-create plugin-data/hello to ensure remove preserves it
    const pluginDataFile = path.join(dir, 'plugin-data', 'hello', 'state.json');
    fs.mkdirSync(path.dirname(pluginDataFile), { recursive: true });
    fs.writeFileSync(pluginDataFile, '{"kept":true}', 'utf8');

    const changes: Array<{ type: string; pluginIds: string[] }> = [];
    const installer = new PluginInstaller({
      dataDir: dir,
      fetchFn: async () =>
        new Response(helloZip, {
          status: 200,
          headers: { 'content-length': String(helloZip.byteLength) },
        }),
      onChanged: (c) => changes.push(c),
    });

    const res = await installer.install('hello', realIndex);
    assert.deepEqual(res.installed, ['hello']);
    assert.equal(fs.existsSync(path.join(dir, 'plugins', 'hello', 'plugin.json')), true);
    assert.equal(fs.existsSync(path.join(dir, 'plugins', 'hello', 'index.js')), true);

    const cfgAfterInstall = loadConfig(dir);
    assert.equal(cfgAfterInstall.plugins.hello?.enabled, true);

    await installer.remove('hello');
    assert.equal(fs.existsSync(path.join(dir, 'plugins', 'hello')), false);
    assert.equal(fs.existsSync(pluginDataFile), true);
    const cfgAfterRemove = loadConfig(dir);
    assert.equal(cfgAfterRemove.plugins.hello, undefined);
    assert.deepEqual(changes, [
      { type: 'install', pluginIds: ['hello'] },
      { type: 'remove', pluginIds: ['hello'] },
    ]);
  });

  it('rejects checksum mismatch and leaves plugins directory untouched', async () => {
    const dir = makeTempDir();
    const realIndex = validateCatalog(
      JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, 'index.json'), 'utf8')),
    );
    const helloZip = Buffer.from(fs.readFileSync(path.join(FIXTURES_DIR, 'hello-0.1.0.zip')));
    // Corrupt one byte without changing size
    helloZip[helloZip.length - 1] ^= 0xff;

    const installer = new PluginInstaller({
      dataDir: dir,
      fetchFn: async () => new Response(helloZip, { status: 200 }),
    });

    await assert.rejects(
      () => installer.install('hello', realIndex),
      (err: unknown) => err instanceof StoreError && err.code === 'CHECKSUM',
    );
    assert.equal(fs.existsSync(path.join(dir, 'plugins', 'hello')), false);
  });

  it('refuses to remove a plugin that another installed plugin depends on', async () => {
    const dir = makeTempDir();
    const baseDir = path.join(dir, 'plugins', 'base');
    const depDir = path.join(dir, 'plugins', 'consumer');
    fs.mkdirSync(baseDir, { recursive: true });
    fs.mkdirSync(depDir, { recursive: true });

    fs.writeFileSync(
      path.join(baseDir, 'plugin.json'),
      JSON.stringify({
        id: 'base',
        version: '1.0.0',
        apiVersion: API_VERSION,
        name: { en: 'Base' },
        description: { en: 'Base' },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(depDir, 'plugin.json'),
      JSON.stringify({
        id: 'consumer',
        version: '1.0.0',
        apiVersion: API_VERSION,
        name: { en: 'Consumer' },
        description: { en: 'Consumer' },
        dependencies: { base: '^1.0.0' },
      }),
      'utf8',
    );

    const installer = new PluginInstaller({
      dataDir: dir,
      fetchFn: async () => new Response(null, { status: 500 }),
    });

    await assert.rejects(
      () => installer.remove('base'),
      (err: unknown) =>
        err instanceof StoreError &&
        err.code === 'IN_USE' &&
        Array.isArray(err.dependents) &&
        err.dependents.includes('consumer'),
    );
    assert.equal(fs.existsSync(baseDir), true);
  });
});
