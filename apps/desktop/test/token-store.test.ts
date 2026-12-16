import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { createTokenStore, type TokenCipher } from '../src/main/token-store.ts';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdb-token-'));
  tempDirs.push(dir);
  return dir;
}

function createFakeCipher(available = true): TokenCipher {
  return {
    isAvailable: () => available,
    encrypt: (plainText) => Buffer.from(`enc:${plainText}`, 'utf8'),
    decrypt: (encrypted) => {
      const text = encrypted.toString('utf8');
      if (!text.startsWith('enc:')) throw new Error('bad ciphertext');
      return text.slice(4);
    },
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('token-store', () => {
  it('encrypts token as base64 in secrets.json and returns only a masked hint', () => {
    const dir = makeTempDir();
    const store = createTokenStore(dir, createFakeCipher());

    assert.deepEqual(store.getStatus(), { hasToken: false, hint: null });
    assert.equal(store.loadToken(), null);

    const status = store.saveToken('  my-secret-discord-token-9876  ');
    assert.deepEqual(status, { hasToken: true, hint: '9876' });
    assert.deepEqual(store.getStatus(), { hasToken: true, hint: '9876' });
    assert.equal(store.loadToken(), 'my-secret-discord-token-9876');

    const rawFile = fs.readFileSync(path.join(dir, 'secrets.json'), 'utf8');
    assert.equal(rawFile.includes('my-secret-discord-token-9876'), false);

    assert.deepEqual(store.clearToken(), { hasToken: false, hint: null });
    assert.equal(store.loadToken(), null);
  });

  it('throws on save when OS encryption is unavailable', () => {
    const dir = makeTempDir();
    const store = createTokenStore(dir, createFakeCipher(false));
    assert.throws(() => store.saveToken('abc'), /safeStorage/);
  });
});
