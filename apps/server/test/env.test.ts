import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { prepareEnvironment } from '../src/env.ts';

describe('prepareEnvironment', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdb-server-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('uses defaults when there is no .env file', () => {
    const env: NodeJS.ProcessEnv = {};
    prepareEnvironment(dir, env);
    assert.equal(env.MODDISCORDBOT_DATA, path.join(dir, 'data'));
    assert.equal(env.MODDISCORDBOT_LOW_MEMORY, '1');
    assert.equal(env.DISCORD_TOKEN, undefined);
  });

  it('loads .env values without overriding variables already set', () => {
    fs.writeFileSync(
      path.join(dir, '.env'),
      'DISCORD_TOKEN=from-file\nMODDISCORDBOT_LOW_MEMORY=0\nMODDISCORDBOT_DATA=/srv/bot\n',
    );
    const env: NodeJS.ProcessEnv = { DISCORD_TOKEN: 'from-panel' };
    prepareEnvironment(dir, env);
    assert.equal(env.DISCORD_TOKEN, 'from-panel');
    assert.equal(env.MODDISCORDBOT_LOW_MEMORY, '0');
    assert.equal(env.MODDISCORDBOT_DATA, '/srv/bot');
  });
});
