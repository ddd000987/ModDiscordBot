import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermissionFlagsBits } from 'discord.js';
import {
  findMissingPermissions,
  formatMissingPermissions,
  formatPluginList,
  formatState,
  lowMemoryClientOptions,
  readHeadlessOptions,
} from '../src/headless.ts';

describe('readHeadlessOptions', () => {
  it('reads and trims the token and the low-memory flag', () => {
    assert.deepEqual(readHeadlessOptions({ DISCORD_TOKEN: '  abc  ', MODDISCORDBOT_LOW_MEMORY: '1' }), {
      token: 'abc',
      lowMemory: true,
    });
  });

  it('treats a missing or blank token as null', () => {
    assert.deepEqual(readHeadlessOptions({}), { token: null, lowMemory: false });
    assert.equal(readHeadlessOptions({ DISCORD_TOKEN: '   ' }).token, null);
  });
});

describe('lowMemoryClientOptions', () => {
  it('provides a cache factory and a message sweeper', () => {
    const options = lowMemoryClientOptions();
    assert.equal(typeof options.makeCache, 'function');
    assert.deepEqual(options.sweepers?.messages, { interval: 3_600, lifetime: 1_800 });
  });
});

describe('formatting', () => {
  it('lists plugins with their state and error', () => {
    assert.equal(formatPluginList([]), 'Loaded plugins: (none)');
    assert.equal(
      formatPluginList([
        { id: 'a', version: '1.0.0', state: 'active' },
        { id: 'b', version: '2.0.0', state: 'failed', error: 'boom' },
      ]),
      'Loaded plugins:\n  - a@1.0.0 [active]\n  - b@2.0.0 [failed] - boom',
    );
  });

  it('describes connection states', () => {
    assert.equal(formatState({ status: 'connecting' }), 'State: connecting');
    assert.equal(
      formatState({ status: 'online', user: { id: '1', tag: 'Bot#0001', avatarUrl: '' } } as never),
      'Online as Bot#0001 (1)',
    );
  });
});

describe('findMissingPermissions', () => {
  it('lists required permissions the bitfield lacks, ignoring unknown names', () => {
    const granted = PermissionFlagsBits.SendMessages | PermissionFlagsBits.ViewChannel;
    assert.deepEqual(
      findMissingPermissions(['ViewChannel', 'SendMessages', 'ManageRoles', 'NotAPermission'], granted),
      ['ManageRoles'],
    );
  });

  it('treats Administrator as having everything', () => {
    assert.deepEqual(findMissingPermissions(['ManageRoles'], PermissionFlagsBits.Administrator), []);
  });

  it('formats a warning with the invite link when available', () => {
    const line = formatMissingPermissions({ id: '1', name: 'Test' }, ['ManageRoles'], 'https://x');
    assert.match(line, /"Test" \(1\).*ManageRoles.*https:\/\/x/);
    assert.match(formatMissingPermissions({ id: '1', name: 'T' }, ['A'], null), /Server Settings/);
  });
});
