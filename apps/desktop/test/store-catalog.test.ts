import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  findAvailableUpdates,
  StoreCatalogClient,
  validateCatalog,
} from '../src/main/store/catalog.ts';

const FIXTURES_DIR = path.resolve(import.meta.dirname, 'fixtures');
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdb-catalog-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('store catalog validation and caching', () => {
  it('validates the real fixture index.json and skips bad entries', () => {
    const realIndex = JSON.parse(
      fs.readFileSync(path.join(FIXTURES_DIR, 'index.json'), 'utf8'),
    ) as { schemaVersion: number; generatedAt: string; plugins: unknown[] };

    const warnings: string[] = [];
    const mixed = {
      ...realIndex,
      plugins: [
        ...realIndex.plugins,
        { id: 'BAD ID', version: '1.0.0' },
        { id: 'bad-sha', version: '1.0.0', apiVersion: 1, name: { en: 'X' }, description: { en: 'Y' }, size: 10, sha256: 'not-hex', url: 'https://example.com/x.zip' },
        realIndex.plugins[0], // duplicate id
      ],
    };

    const catalog = validateCatalog(mixed, (msg) => warnings.push(msg));
    assert.equal(catalog.schemaVersion, 1);
    assert.equal(catalog.plugins.length, realIndex.plugins.length);
    assert.equal(warnings.length, 3);
  });

  it('rejects unsupported schemaVersion', () => {
    assert.throws(
      () => validateCatalog({ schemaVersion: 2, generatedAt: '2026-01-01T00:00:00Z', plugins: [] }),
      /schemaVersion/,
    );
  });

  it('caches last good catalog to disk and falls back offline', async () => {
    const dir = makeTempDir();
    const realIndexText = fs.readFileSync(path.join(FIXTURES_DIR, 'index.json'), 'utf8');

    let shouldFail = false;
    const client = new StoreCatalogClient({
      dataDir: dir,
      fetchFn: async () => {
        if (shouldFail) {
          throw new Error('offline');
        }
        return new Response(realIndexText, { status: 200 });
      },
    });

    const first = await client.fetch('https://example.com/index.json');
    assert.equal(first.fromCache, false);
    assert.equal(first.error, undefined);
    assert.ok(first.catalog && first.catalog.plugins.length >= 2);
    assert.equal(fs.existsSync(path.join(dir, 'store-cache.json')), true);

    shouldFail = true;
    const second = await client.fetch('https://example.com/index.json');
    assert.equal(second.fromCache, true);
    assert.match(second.error ?? '', /offline/);
    assert.equal(second.catalog?.plugins.length, first.catalog.plugins.length);
  });

  it('finds available updates for compatible installed plugins', () => {
    const realIndex = validateCatalog(
      JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, 'index.json'), 'utf8')),
    );
    const updates = findAvailableUpdates(realIndex, [
      { id: 'hello', version: '0.0.9' },
      { id: 'ticket', version: '1.0.0' },
    ]);
    assert.deepEqual(updates, { hello: '0.1.0' });
  });
});
