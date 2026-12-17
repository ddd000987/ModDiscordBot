import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ConfigField } from '@moddiscordbot/sdk';
import { applyConfigDefaults, validateConfigValues } from '../src/plugin-config.ts';

const sampleSchema: ConfigField[] = [
  {
    key: 'greeting',
    type: 'string',
    label: { en: 'Greeting' },
    default: 'Hello',
    required: true,
  },
  {
    key: 'bio',
    type: 'text',
    label: { en: 'Bio' },
  },
  {
    key: 'limit',
    type: 'number',
    label: { en: 'Limit' },
    min: 1,
    max: 10,
    integer: true,
    default: 5,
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
    options: [
      { value: 'fast', label: { en: 'Fast' } },
      { value: 'safe', label: { en: 'Safe' } },
    ],
    default: 'fast',
  },
];

describe('applyConfigDefaults', () => {
  it('fills missing fields with defaults, omits fields without defaults, and preserves unknown keys', () => {
    const raw = { customKey: 42 };
    const result = applyConfigDefaults(sampleSchema, raw);

    assert.deepEqual(result, {
      customKey: 42,
      greeting: 'Hello',
      limit: 5,
      ephemeral: false,
      mode: 'fast',
    });
    assert.equal('bio' in result, false);
    assert.deepEqual(raw, { customKey: 42 });
  });

  it('keeps valid raw values and replaces wrong-type values with defaults or omits them', () => {
    const result = applyConfigDefaults(sampleSchema, {
      greeting: 'Hi',
      bio: 123,
      limit: 'not-a-number',
      ephemeral: true,
      mode: null,
    });

    assert.deepEqual(result, {
      greeting: 'Hi',
      limit: 5,
      ephemeral: true,
      mode: 'fast',
    });
    assert.equal('bio' in result, false);
  });

  it('returns a shallow copy of raw when schema is undefined', () => {
    const raw = { a: 1 };
    const result = applyConfigDefaults(undefined, raw);
    assert.deepEqual(result, { a: 1 });
    assert.notEqual(result, raw);
  });
});

describe('validateConfigValues', () => {
  it('accepts valid values and null for non-required fields', () => {
    const errors = validateConfigValues(sampleSchema, {
      greeting: 'Welcome',
      bio: null,
      limit: 3,
      ephemeral: true,
      mode: null,
    });
    assert.deepEqual(errors, {});
  });

  it('reports unknown keys', () => {
    const errors = validateConfigValues(sampleSchema, {
      greeting: 'Hello',
      extra: 'nope',
    });
    assert.deepEqual(errors, { extra: 'unknown' });
  });

  it('reports required, type, min, max, integer, and option errors', () => {
    assert.deepEqual(
      validateConfigValues(sampleSchema, { greeting: null }),
      { greeting: 'required' },
    );
    assert.deepEqual(
      validateConfigValues(sampleSchema, { greeting: '   ' }),
      { greeting: 'required' },
    );
    assert.deepEqual(
      validateConfigValues(sampleSchema, { greeting: 'Hi', ephemeral: 'true' }),
      { ephemeral: 'type' },
    );
    assert.deepEqual(
      validateConfigValues(sampleSchema, { greeting: 'Hi', limit: 0 }),
      { limit: 'min' },
    );
    assert.deepEqual(
      validateConfigValues(sampleSchema, { greeting: 'Hi', limit: 11 }),
      { limit: 'max' },
    );
    assert.deepEqual(
      validateConfigValues(sampleSchema, { greeting: 'Hi', limit: 2.5 }),
      { limit: 'integer' },
    );
    assert.deepEqual(
      validateConfigValues(sampleSchema, { greeting: 'Hi', mode: 'invalid' }),
      { mode: 'option' },
    );
  });
});
