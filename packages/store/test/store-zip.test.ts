import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { StoreError } from '../src/main/store/errors.ts';
import { extractZipSafe } from '../src/main/store/zip.ts';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdb-zip-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('extractZipSafe', () => {
  it('extracts a valid archive', () => {
    const dir = makeTempDir();
    const archive = zipSync({
      'plugin.json': strToU8('{"id":"demo"}'),
      'nested/file.txt': strToU8('hello'),
    });

    extractZipSafe(archive, dir);
    assert.equal(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8'), '{"id":"demo"}');
    assert.equal(fs.readFileSync(path.join(dir, 'nested', 'file.txt'), 'utf8'), 'hello');
  });

  it('rejects zip-slip path traversal entries', () => {
    const dir = makeTempDir();
    const archive = zipSync({
      '../escape.txt': strToU8('bad'),
    });

    assert.throws(
      () => extractZipSafe(archive, dir),
      (err: unknown) => err instanceof StoreError && err.code === 'INVALID_PACKAGE',
    );
    assert.equal(fs.existsSync(path.resolve(dir, '..', 'escape.txt')), false);
  });

  it('rejects absolute paths inside zip', () => {
    const dir = makeTempDir();
    const archive = zipSync({
      '/etc/passwd': strToU8('bad'),
    });

    assert.throws(
      () => extractZipSafe(archive, dir),
      (err: unknown) => err instanceof StoreError && err.code === 'INVALID_PACKAGE',
    );
  });

  it('rejects archives exceeding unpacked size limit', () => {
    const dir = makeTempDir();
    const archive = zipSync({
      'big.bin': new Uint8Array(1024),
    });

    assert.throws(
      () => extractZipSafe(archive, dir, { maxUnpackedBytes: 512 }),
      (err: unknown) => err instanceof StoreError && err.code === 'INVALID_PACKAGE',
    );
  });

  it('rejects archives exceeding file count limit', () => {
    const dir = makeTempDir();
    const files: Record<string, Uint8Array> = {};
    for (let i = 0; i < 6; i += 1) {
      files[`f${i}.txt`] = strToU8('x');
    }
    const archive = zipSync(files);

    assert.throws(
      () => extractZipSafe(archive, dir, { maxFiles: 5 }),
      (err: unknown) => err instanceof StoreError && err.code === 'INVALID_PACKAGE',
    );
  });
});
