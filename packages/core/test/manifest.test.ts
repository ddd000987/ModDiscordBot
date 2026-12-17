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

  it('accepts a valid configSchema covering all field types', () => {
    const schema = [
      {
        key: 'greeting',
        type: 'string',
        label: { en: 'Greeting', 'zh-TW': '問候語' },
        description: { en: 'Message prefix' },
        placeholder: { en: 'Hello' },
        default: 'Hello',
        required: true,
      },
      {
        key: 'welcome_body',
        type: 'text',
        label: { en: 'Welcome message' },
        default: 'Line 1\nLine 2',
      },
      {
        key: 'max_items',
        type: 'number',
        label: { en: 'Max items' },
        min: 1,
        max: 100,
        integer: true,
        default: 10,
      },
      {
        key: 'ephemeral',
        type: 'boolean',
        label: { en: 'Ephemeral' },
        default: false,
      },
      {
        key: 'mode',
        type: 'select',
        label: { en: 'Mode' },
        required: true,
        options: [
          { value: 'fast', label: { en: 'Fast' } },
          { value: 'safe', label: { en: 'Safe' } },
        ],
        default: 'fast',
      },
    ];

    const manifest = validateManifest(validRaw({ configSchema: schema }), 'my-plugin');
    assert.deepEqual(manifest.configSchema, schema);
  });

  it('accepts a settingsNote and rejects an invalid one', () => {
    const note = { en: 'Use /example settings in Discord.', 'zh-TW': '請在 Discord 使用 /example settings。' };
    const manifest = validateManifest(validRaw({ settingsNote: note }), 'my-plugin');
    assert.deepEqual(manifest.settingsNote, note);
    assert.throws(
      () => validateManifest(validRaw({ settingsNote: 'plain string' }), 'my-plugin'),
      /settingsNote/,
    );
    assert.throws(
      () => validateManifest(validRaw({ settingsNote: { 'zh-TW': 'missing en' } }), 'my-plugin'),
      /settingsNote\.en/,
    );
  });

  it('rejects invalid configSchema entries', () => {
    assert.throws(
      () => validateManifest(validRaw({ configSchema: 'not-array' }), 'my-plugin'),
      /configSchema/,
    );
    // Bad key
    assert.throws(
      () =>
        validateManifest(
          validRaw({
            configSchema: [{ key: '1bad', type: 'string', label: { en: 'Bad' } }],
          }),
          'my-plugin',
        ),
      /configSchema\[0\]\.key/,
    );
    // Duplicate key
    assert.throws(
      () =>
        validateManifest(
          validRaw({
            configSchema: [
              { key: 'dup', type: 'string', label: { en: 'One' } },
              { key: 'dup', type: 'boolean', label: { en: 'Two' } },
            ],
          }),
          'my-plugin',
        ),
      /configSchema\[1\]\.key/,
    );
    // Bad type
    assert.throws(
      () =>
        validateManifest(
          validRaw({
            configSchema: [{ key: 'x', type: 'date', label: { en: 'Date' } }],
          }),
          'my-plugin',
        ),
      /configSchema\[0\]\.type/,
    );
    // Select without options
    assert.throws(
      () =>
        validateManifest(
          validRaw({
            configSchema: [{ key: 'mode', type: 'select', label: { en: 'Mode' } }],
          }),
          'my-plugin',
        ),
      /configSchema\[0\]\.options/,
    );
    // Default of wrong type
    assert.throws(
      () =>
        validateManifest(
          validRaw({
            configSchema: [
              { key: 'flag', type: 'boolean', label: { en: 'Flag' }, default: 'yes' },
            ],
          }),
          'my-plugin',
        ),
      /configSchema\[0\]\.default/,
    );
    // Number default violating integer or bounds
    assert.throws(
      () =>
        validateManifest(
          validRaw({
            configSchema: [
              {
                key: 'count',
                type: 'number',
                label: { en: 'Count' },
                integer: true,
                default: 1.5,
              },
            ],
          }),
          'my-plugin',
        ),
      /configSchema\[0\]\.default/,
    );
    assert.throws(
      () =>
        validateManifest(
          validRaw({
            configSchema: [
              { key: 'count', type: 'number', label: { en: 'Count' }, min: 5, default: 2 },
            ],
          }),
          'my-plugin',
        ),
      /configSchema\[0\]\.default/,
    );
    // min > max
    assert.throws(
      () =>
        validateManifest(
          validRaw({
            configSchema: [
              { key: 'count', type: 'number', label: { en: 'Count' }, min: 10, max: 5 },
            ],
          }),
          'my-plugin',
        ),
      /configSchema\[0\]\.min/,
    );
    // options on non-select
    assert.throws(
      () =>
        validateManifest(
          validRaw({
            configSchema: [
              {
                key: 'name',
                type: 'string',
                label: { en: 'Name' },
                options: [{ value: 'a', label: { en: 'A' } }],
              },
            ],
          }),
          'my-plugin',
        ),
      /configSchema\[0\]\.options/,
    );
    // min on non-number
    assert.throws(
      () =>
        validateManifest(
          validRaw({
            configSchema: [
              { key: 'name', type: 'string', label: { en: 'Name' }, min: 1 },
            ],
          }),
          'my-plugin',
        ),
      /configSchema\[0\]\.min/,
    );
    // select default not in options
    assert.throws(
      () =>
        validateManifest(
          validRaw({
            configSchema: [
              {
                key: 'mode',
                type: 'select',
                label: { en: 'Mode' },
                options: [{ value: 'a', label: { en: 'A' } }],
                default: 'b',
              },
            ],
          }),
          'my-plugin',
        ),
      /configSchema\[0\]\.default/,
    );
  });
});
