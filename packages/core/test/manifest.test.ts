import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { API_VERSION } from '@moddiscordbot/sdk';
import { validateManifest } from '../src/manifest.ts';

function validRaw(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'my-plugin',
    version: '1.2.3',
    apiVersion: API_VERSION,
    name: { en: 'My Plugin', 'zh-TW': '我的插件' },
    description: { en: 'A test plugin' },
    ...overrides,
  };
}

describe('validateManifest', () => {
  it('accepts a valid manifest and defaults main to index.js', () => {
    const manifest = validateManifest(validRaw(), 'my-plugin');
    assert.equal(manifest.id, 'my-plugin');
    assert.equal(manifest.version, '1.2.3');
    assert.equal(manifest.apiVersion, API_VERSION);
    assert.equal(manifest.main, 'index.js');
    assert.equal(manifest.name.en, 'My Plugin');
    assert.equal(manifest.description.en, 'A test plugin');
  });

  it('accepts optional fields (main, author, intents, permissions, dependencies)', () => {
    const manifest = validateManifest(
      validRaw({
        main: 'src/entry.js',
        author: 'Alice',
        intents: ['Guilds', 'GuildMessages'],
        permissions: ['SendMessages'],
        dependencies: { base: '^1.0.0' },
      }),
      'my-plugin',
    );
    assert.equal(manifest.main, 'src/entry.js');
    assert.equal(manifest.author, 'Alice');
    assert.deepEqual(manifest.intents, ['Guilds', 'GuildMessages']);
    assert.deepEqual(manifest.permissions, ['SendMessages']);
    assert.deepEqual(manifest.dependencies, { base: '^1.0.0' });
  });

  it('rejects non-object manifest', () => {
    assert.throws(() => validateManifest(null, 'my-plugin'), /object/i);
    assert.throws(() => validateManifest([], 'my-plugin'), /object/i);
  });

  it('rejects invalid id format or id mismatching folderName', () => {
    assert.throws(() => validateManifest(validRaw({ id: 'Bad_Id' }), 'Bad_Id'), /id/i);
    assert.throws(() => validateManifest(validRaw({ id: '-leading' }), '-leading'), /id/i);
    assert.throws(() => validateManifest(validRaw({ id: 'other' }), 'my-plugin'), /folder name/i);
  });

  it('rejects invalid semver versions', () => {
    assert.throws(() => validateManifest(validRaw({ version: '1.2' }), 'my-plugin'), /version/i);
    assert.throws(() => validateManifest(validRaw({ version: 'v1.2.3' }), 'my-plugin'), /version/i);
    assert.throws(() => validateManifest(validRaw({ version: '01.2.3' }), 'my-plugin'), /version/i);
  });

  it('rejects wrong apiVersion', () => {
    assert.throws(
      () => validateManifest(validRaw({ apiVersion: API_VERSION + 1 }), 'my-plugin'),
      /apiVersion/i,
    );
  });

  it('rejects missing or empty name.en / description.en', () => {
    assert.throws(() => validateManifest(validRaw({ name: { en: '' } }), 'my-plugin'), /name\.en/i);
    assert.throws(
      () => validateManifest(validRaw({ description: { 'zh-TW': 'only zh' } }), 'my-plugin'),
      /description\.en/i,
    );
  });

  it('rejects invalid intents, permissions, and dependencies', () => {
    assert.throws(
      () => validateManifest(validRaw({ intents: [123] }), 'my-plugin'),
      /intents/i,
    );
    assert.throws(
      () => validateManifest(validRaw({ permissions: 'SendMessages' }), 'my-plugin'),
      /permissions/i,
    );
    assert.throws(
      () => validateManifest(validRaw({ dependencies: ['foo'] }), 'my-plugin'),
      /dependencies/i,
    );
    assert.throws(
      () => validateManifest(validRaw({ dependencies: { foo: 1 } }), 'my-plugin'),
      /dependencies\.foo/i,
    );
  });

  it('rejects main paths that are absolute or escape the plugin folder', () => {
    assert.throws(
      () => validateManifest(validRaw({ main: '../escape.js' }), 'my-plugin'),
      /main/i,
    );
    assert.throws(
      () => validateManifest(validRaw({ main: 'sub/../../escape.js' }), 'my-plugin'),
      /main/i,
    );
    assert.throws(
      () => validateManifest(validRaw({ main: '/abs/path.js' }), 'my-plugin'),
      /main/i,
    );
    assert.throws(
      () => validateManifest(validRaw({ main: 'C:\\abs\\path.js' }), 'my-plugin'),
      /main/i,
    );
  });
});
