import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { setEnvValue, updatePluginsEnv } from '../src/env-file.ts';

describe('env-file', () => {
  let dir: string;
  let envPath: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdb-env-file-'));
    envPath = path.join(dir, '.env');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('creates .env when absent', () => {
    setEnvValue(envPath, 'MODDISCORDBOT_LANGUAGE', 'zh-TW');
    assert.equal(fs.readFileSync(envPath, 'utf8'), 'MODDISCORDBOT_LANGUAGE=zh-TW\n');
  });

  it('updates an existing key in place while preserving comments, blank lines, and order', () => {
    const initial = [
      '# Bot configuration',
      'DISCORD_TOKEN=secret',
      '',
      '# Plugins list',
      'PLUGINS=ticket,roles',
      'MODDISCORDBOT_LANGUAGE=en',
      '',
    ].join('\n');
    fs.writeFileSync(envPath, initial, 'utf8');

    setEnvValue(envPath, 'PLUGINS', 'ticket,roles,welcome');

    const expected = [
      '# Bot configuration',
      'DISCORD_TOKEN=secret',
      '',
      '# Plugins list',
      'PLUGINS=ticket,roles,welcome',
      'MODDISCORDBOT_LANGUAGE=en',
      '',
    ].join('\n');
    assert.equal(fs.readFileSync(envPath, 'utf8'), expected);
  });

  it('appends a missing key and preserves CRLF line endings', () => {
    fs.writeFileSync(envPath, '# Header\r\nDISCORD_TOKEN=abc\r\n', 'utf8');
    setEnvValue(envPath, 'MODDISCORDBOT_LANGUAGE', 'zh-TW');
    assert.equal(
      fs.readFileSync(envPath, 'utf8'),
      '# Header\r\nDISCORD_TOKEN=abc\r\nMODDISCORDBOT_LANGUAGE=zh-TW\r\n',
    );
  });

  it('appends cleanly when the existing file has no trailing newline', () => {
    fs.writeFileSync(envPath, 'DISCORD_TOKEN=abc', 'utf8');
    setEnvValue(envPath, 'MODDISCORDBOT_LANGUAGE', 'en');
    assert.equal(fs.readFileSync(envPath, 'utf8'), 'DISCORD_TOKEN=abc\nMODDISCORDBOT_LANGUAGE=en\n');
  });

  it('adds and removes plugin IDs in PLUGINS preserving order and avoiding duplicates', () => {
    fs.writeFileSync(envPath, 'DISCORD_TOKEN=abc\nPLUGINS=ticket, roles, ticket\n', 'utf8');

    const afterAdd = updatePluginsEnv(envPath, 'add', 'welcome');
    assert.deepEqual(afterAdd, ['ticket', 'roles', 'welcome']);
    assert.match(fs.readFileSync(envPath, 'utf8'), /^PLUGINS=ticket,roles,welcome$/m);

    const afterDup = updatePluginsEnv(envPath, 'add', 'ROLES');
    assert.deepEqual(afterDup, ['ticket', 'roles', 'welcome']);

    const afterRemove = updatePluginsEnv(envPath, 'remove', 'roles');
    assert.deepEqual(afterRemove, ['ticket', 'welcome']);
    assert.match(fs.readFileSync(envPath, 'utf8'), /^PLUGINS=ticket,welcome$/m);
  });
});
