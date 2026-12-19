import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import type { BotState, ConfigField } from '@moddiscordbot/core';
import type { HeadlessConsoleApi } from '@moddiscordbot/core/headless-console';
import type { PluginInfo } from '@moddiscordbot/core/protocol';
import type { FetchLike, StoreCatalog } from '@moddiscordbot/store';
import {
  createConsoleDispatcher,
  parseConfigFieldValue,
  startHeadlessConsole,
} from '../src/console.ts';

function writePlugin(
  dataDir: string,
  id: string,
  manifest: Record<string, unknown>,
): void {
  const pluginDir = path.join(dataDir, 'plugins', id);
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.writeFileSync(
    path.join(pluginDir, 'plugin.json'),
    JSON.stringify({ id, apiVersion: 1, ...manifest }, null, 2),
    'utf8',
  );
  fs.writeFileSync(path.join(pluginDir, 'index.js'), 'export default { name: "test", apply() {} };\n');
}

function makeZipPackage(manifest: Record<string, unknown>): {
  bytes: Uint8Array;
  sha256: string;
} {
  const bytes = zipSync({
    'plugin.json': strToU8(JSON.stringify(manifest)),
    'index.js': strToU8('export default { name: "pkg", apply() {} };\n'),
  });
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  return { bytes, sha256 };
}

function createMemoryOutput(): { stream: PassThrough; read: () => string; clear: () => void } {
  const stream = new PassThrough();
  let buf = '';
  stream.on('data', (chunk: Buffer) => {
    buf += chunk.toString('utf8');
  });
  return {
    stream,
    read: () => buf,
    clear: () => {
      buf = '';
    },
  };
}

describe('parseConfigFieldValue', () => {
  it('parses numbers, booleans, strings, and selects', () => {
    const numField: ConfigField = { key: 'n', type: 'number', label: { en: 'N' } };
    assert.deepEqual(parseConfigFieldValue(numField, '42'), { ok: true, value: 42 });
    assert.deepEqual(parseConfigFieldValue(numField, '-3.5'), { ok: true, value: -3.5 });
    assert.deepEqual(parseConfigFieldValue(numField, 'abc'), { ok: false, errorCode: 'type' });
    assert.deepEqual(parseConfigFieldValue(numField, '   '), { ok: false, errorCode: 'type' });

    const boolField: ConfigField = { key: 'b', type: 'boolean', label: { en: 'B' } };
    for (const truthy of ['true', 'TRUE', 'on', 'yes', '1']) {
      assert.deepEqual(parseConfigFieldValue(boolField, truthy), { ok: true, value: true });
    }
    for (const falsy of ['false', 'OFF', 'no', '0']) {
      assert.deepEqual(parseConfigFieldValue(boolField, falsy), { ok: true, value: false });
    }
    assert.deepEqual(parseConfigFieldValue(boolField, 'maybe'), { ok: false, errorCode: 'type' });

    const strField: ConfigField = { key: 's', type: 'string', label: { en: 'S' } };
    assert.deepEqual(parseConfigFieldValue(strField, 'hello world'), {
      ok: true,
      value: 'hello world',
    });
  });
});

describe('headless console commands', () => {
  let dir: string;
  let dataDir: string;
  let envFilePath: string;
  let botState: BotState;
  let inviteUrl: string | null;
  let runtimePlugins: PluginInfo[];
  let shutdownCalled: boolean;
  let api: HeadlessConsoleApi;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdb-console-'));
    dataDir = path.join(dir, 'data');
    envFilePath = path.join(dir, '.env');
    fs.mkdirSync(dataDir, { recursive: true });

    botState = {
      status: 'online',
      user: { id: '123456', tag: 'TestBot#0001', avatarUrl: null },
    };
    inviteUrl = 'https://discord.com/oauth2/authorize?client_id=123456';
    runtimePlugins = [{ id: 'greeter', version: '1.0.0', state: 'active' }];
    shutdownCalled = false;

    api = {
      getState: () => botState,
      getInviteUrl: () => inviteUrl,
      getPlugins: () => runtimePlugins,
      shutdown: async () => {
        shutdownCalled = true;
      },
    };

    writePlugin(dataDir, 'greeter', {
      version: '1.0.0',
      name: { en: 'Greeter', 'zh-TW': '歡迎插件' },
      description: { en: 'Greets new members', 'zh-TW': '歡迎新成員' },
      configSchema: [
        {
          key: 'message',
          type: 'string',
          label: { en: 'Greeting', 'zh-TW': '歡迎詞' },
          description: { en: 'Text to send', 'zh-TW': '要發送的文字' },
          default: 'Welcome!',
          required: true,
        },
        {
          key: 'maxRetries',
          type: 'number',
          label: { en: 'Retries' },
          default: 3,
          integer: true,
          min: 1,
          max: 10,
        },
        {
          key: 'enabledFeature',
          type: 'boolean',
          label: { en: 'Feature' },
          default: false,
        },
        {
          key: 'mode',
          type: 'select',
          label: { en: 'Mode' },
          default: 'short',
          options: [
            { value: 'short', label: { en: 'Short' } },
            { value: 'long', label: { en: 'Long' } },
          ],
        },
      ],
    });

    writePlugin(dataDir, 'note-only', {
      version: '0.5.0',
      name: { en: 'Note Only' },
      description: { en: 'No schema' },
      settingsNote: { en: 'Use /setup in Discord.' },
    });
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('handles help, status, invite, plugins, enable, disable, and stop', async () => {
    const out = createMemoryOutput();
    const env: NodeJS.ProcessEnv = { MODDISCORDBOT_LANGUAGE: 'en' };
    const dispatcher = createConsoleDispatcher({ api, dataDir, envFilePath, env, output: out.stream });

    await dispatcher.executeLine('HELP');
    assert.match(out.read(), /Available commands:/);
    assert.match(out.read(), /status/);

    out.clear();
    await dispatcher.executeLine('help config');
    assert.match(out.read(), /Usage: config <id>/);

    out.clear();
    await dispatcher.executeLine('status');
    assert.match(out.read(), /online as TestBot#0001/);
    assert.match(out.read(), /greeter@1\.0\.0 \[active\]/);

    out.clear();
    await dispatcher.executeLine('invite');
    assert.match(out.read(), /https:\/\/discord\.com\/oauth2\/authorize/);

    inviteUrl = null;
    out.clear();
    await dispatcher.executeLine('invite');
    assert.match(out.read(), /Not connected yet/);

    out.clear();
    await dispatcher.executeLine('plugins');
    assert.match(out.read(), /greeter@1\.0\.0 \[enabled \/ active\] - Greeter/);

    out.clear();
    await dispatcher.executeLine('disable greeter');
    assert.match(out.read(), /Plugin "greeter" disabled/);
    assert.match(out.read(), /Restart the server/);

    out.clear();
    await dispatcher.executeLine('enable greeter');
    assert.match(out.read(), /Plugin "greeter" enabled/);

    out.clear();
    await dispatcher.executeLine('unknown-cmd');
    assert.match(out.read(), /Unknown command "unknown-cmd"/);

    out.clear();
    await dispatcher.executeLine('stop');
    assert.equal(shutdownCalled, true);
  });

  it('views, edits, validates, and resets plugin config', async () => {
    const out = createMemoryOutput();
    const env: NodeJS.ProcessEnv = { MODDISCORDBOT_LANGUAGE: 'en' };
    const dispatcher = createConsoleDispatcher({ api, dataDir, envFilePath, env, output: out.stream });

    await dispatcher.executeLine('config greeter');
    assert.match(out.read(), /message = Welcome! \(default\)/);
    assert.match(out.read(), /maxRetries = 3 \(default\)/);
    assert.match(out.read(), /options: short \(Short\), long \(Long\)/);

    out.clear();
    await dispatcher.executeLine('config note-only');
    assert.match(out.read(), /Use \/setup in Discord\./);
    assert.match(out.read(), /no configurable settings/);

    // Valid edits
    out.clear();
    await dispatcher.executeLine('config greeter message Hello, new friend!');
    assert.match(out.read(), /Updated greeter\.message = Hello, new friend!\./);
    assert.match(out.read(), /Restart the server/);

    out.clear();
    await dispatcher.executeLine('config greeter maxRetries 5');
    assert.match(out.read(), /Updated greeter\.maxRetries = 5\./);

    out.clear();
    await dispatcher.executeLine('config greeter enabledFeature yes');
    assert.match(out.read(), /Updated greeter\.enabledFeature = true\./);

    out.clear();
    await dispatcher.executeLine('config greeter mode long');
    assert.match(out.read(), /Updated greeter\.mode = long\./);

    // Validation errors
    out.clear();
    await dispatcher.executeLine('config greeter maxRetries 99');
    assert.match(out.read(), /must be at most 10/);

    out.clear();
    await dispatcher.executeLine('config greeter maxRetries 2.5');
    assert.match(out.read(), /must be a whole number/);

    out.clear();
    await dispatcher.executeLine('config greeter mode invalid');
    assert.match(out.read(), /must be one of: short, long/);

    out.clear();
    await dispatcher.executeLine('config greeter enabledFeature notabool');
    assert.match(out.read(), /expected a boolean value/);

    // Reset one key and reset all
    out.clear();
    await dispatcher.executeLine('config greeter reset maxRetries');
    assert.match(out.read(), /Reset greeter\.maxRetries to default/);

    out.clear();
    await dispatcher.executeLine('config greeter reset');
    assert.match(out.read(), /Reset all settings for "greeter" to defaults/);
  });

  it('handles store list, install, remove, and dependent blocking', async () => {
    const depManifest = {
      id: 'base-lib',
      version: '1.0.0',
      apiVersion: 1,
      name: { en: 'Base Lib' },
      description: { en: 'Shared library' },
    };
    const appManifest = {
      id: 'ticket',
      version: '1.2.0',
      apiVersion: 1,
      name: { en: 'Ticket' },
      description: { en: 'Support tickets' },
      dependencies: { 'base-lib': '^1.0.0' },
    };
    const depPkg = makeZipPackage(depManifest);
    const appPkg = makeZipPackage(appManifest);

    const catalog: StoreCatalog = {
      schemaVersion: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
      plugins: [
        {
          ...depManifest,
          size: depPkg.bytes.byteLength,
          sha256: depPkg.sha256,
          url: 'https://store.example/base-lib.zip',
        },
        {
          ...appManifest,
          size: appPkg.bytes.byteLength,
          sha256: appPkg.sha256,
          url: 'https://store.example/ticket.zip',
        },
      ],
    };

    const fetchFn: FetchLike = async (url) => {
      if (url === 'https://store.example/index.json') {
        return new Response(JSON.stringify(catalog), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === 'https://store.example/base-lib.zip') {
        return new Response(Buffer.from(depPkg.bytes), { status: 200 });
      }
      if (url === 'https://store.example/ticket.zip') {
        return new Response(Buffer.from(appPkg.bytes), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    };

    const out = createMemoryOutput();
    const env: NodeJS.ProcessEnv = {
      MODDISCORDBOT_LANGUAGE: 'en',
      STORE_URL: 'https://store.example/index.json',
    };
    const dispatcher = createConsoleDispatcher({
      api,
      dataDir,
      envFilePath,
      env,
      output: out.stream,
      fetchFn,
    });

    await dispatcher.executeLine('store');
    assert.match(out.read(), /Fetching plugin store catalog/);
    assert.match(out.read(), /ticket@1\.2\.0 \[available\] - Support tickets/);

    out.clear();
    await dispatcher.executeLine('store install ticket');
    assert.match(out.read(), /Installed: base-lib, ticket\./);
    assert.match(fs.readFileSync(envFilePath, 'utf8'), /^PLUGINS=ticket$/m);

    // Removing base-lib is blocked because ticket depends on it
    out.clear();
    await dispatcher.executeLine('store remove base-lib');
    assert.match(out.read(), /Cannot remove "base-lib" because it is required by: ticket/);

    // Removing ticket succeeds and updates .env
    out.clear();
    await dispatcher.executeLine('store remove ticket');
    assert.match(out.read(), /Removed plugin "ticket"/);
    assert.match(fs.readFileSync(envFilePath, 'utf8'), /^PLUGINS=$/m);
  });

  it('switches language immediately, persists to .env, and survives stdin EOF (smoke)', async () => {
    const input = new PassThrough();
    const out = createMemoryOutput();
    const env: NodeJS.ProcessEnv = { MODDISCORDBOT_LANGUAGE: 'en' };

    const controller = startHeadlessConsole({
      api,
      dataDir,
      envFilePath,
      env,
      input,
      output: out.stream,
    });

    input.write('help\nplugins\nlanguage zh-TW\nhelp\n');
    input.end();

    // Wait for readline queue to drain after EOF
    await new Promise((resolve) => setTimeout(resolve, 100));

    const text = out.read();
    assert.match(text, /Type "help" for available commands\./);
    assert.match(text, /Available commands:/);
    assert.match(text, /greeter@1\.0\.0 \[enabled \/ active\] - Greeter/);
    assert.match(text, /主控台語言已切換為 zh-TW/);
    assert.match(text, /可用指令：/);
    assert.equal(controller.getLanguage(), 'zh-TW');
    assert.match(fs.readFileSync(envFilePath, 'utf8'), /^MODDISCORDBOT_LANGUAGE=zh-TW$/m);

    controller.close();
  });

  it('catches command errors without crashing the bot', async () => {
    const out = createMemoryOutput();
    const brokenApi: HeadlessConsoleApi = {
      ...api,
      getState: () => {
        throw new Error('simulated failure');
      },
    };
    const dispatcher = createConsoleDispatcher({
      api: brokenApi,
      dataDir,
      envFilePath,
      env: { MODDISCORDBOT_LANGUAGE: 'en' },
      output: out.stream,
    });

    await dispatcher.executeLine('status');
    assert.match(out.read(), /Error: simulated failure/);
  });
});
