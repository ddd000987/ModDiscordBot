import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { StoreCatalog } from '@moddiscordbot/store';
import { parsePluginList, planSync } from '../src/plugins.ts';

function catalog(entries: Array<[string, string]>): StoreCatalog {
  return {
    schemaVersion: 1,
    generatedAt: '2026-01-01T00:00:00Z',
    plugins: entries.map(([id, version]) => ({
      id,
      version,
      apiVersion: 1,
      name: { en: id },
      description: { en: id },
      size: 1,
      sha256: '0'.repeat(64),
      url: `https://example.invalid/${id}.zip`,
    })),
  };
}

describe('parsePluginList', () => {
  it('splits on commas and whitespace, lowercases and dedupes', () => {
    assert.deepEqual(parsePluginList(' Roles, member-log  ticket,roles,,'), ['roles', 'member-log', 'ticket']);
  });

  it('returns an empty list for a missing value and reports invalid ids', () => {
    assert.deepEqual(parsePluginList(undefined), []);
    const warnings: string[] = [];
    assert.deepEqual(parsePluginList('ok,../bad', (_l, m) => warnings.push(m)), ['ok']);
    assert.equal(warnings.length, 1);
  });
});

describe('planSync', () => {
  const store = catalog([['roles', '1.1.0'], ['ticket', '1.0.2']]);

  it('installs missing, updates outdated and keeps current plugins', () => {
    const installed = new Map<string, string | null>([['roles', '1.0.0'], ['ticket', '1.0.2']]);
    assert.deepEqual(planSync(['roles', 'ticket', 'nope'], store, installed, true), [
      { id: 'roles', action: 'update', from: '1.0.0', to: '1.1.0' },
      { id: 'ticket', action: 'current', version: '1.0.2' },
      { id: 'nope', action: 'missing' },
    ]);
    assert.deepEqual(planSync(['roles'], store, new Map(), true), [{ id: 'roles', action: 'install' }]);
  });

  it('only reports updates when auto update is off, and reinstalls broken plugins', () => {
    const installed = new Map<string, string | null>([['roles', '1.0.0'], ['ticket', null]]);
    assert.deepEqual(planSync(['roles', 'ticket'], store, installed, false), [
      { id: 'roles', action: 'outdated', version: '1.0.0', latest: '1.1.0' },
      { id: 'ticket', action: 'install' },
    ]);
  });
});
