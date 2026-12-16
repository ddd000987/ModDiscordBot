import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { Context } from 'cordis';
import { Client } from 'discord.js';
import { API_VERSION, Service } from '@moddiscordbot/sdk';
import { botEntry, type BotMessage } from '../src/index.ts';
import { PluginLoader } from '../src/loader.ts';
import { installSharedModules } from '../src/shared-modules.ts';

describe('shared-modules', () => {
  const tmpDirs: string[] = [];

  after(() => {
    for (const dir of tmpDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('resolves @moddiscordbot/sdk and discord.js to core singletons for external plugins', async () => {
    const pluginsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'moddiscordbot-shared-'));
    tmpDirs.push(pluginsDir);

    const pluginDir = path.join(pluginsDir, 'ext-shared');
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(
      path.join(pluginDir, 'plugin.json'),
      JSON.stringify({
        id: 'ext-shared',
        version: '1.0.0',
        apiVersion: API_VERSION,
        name: { en: 'External Shared' },
        description: { en: 'Tests shared module resolution' },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(pluginDir, 'index.js'),
      `import { Service } from '@moddiscordbot/sdk';
import { Client } from 'discord.js';

export default {
  name: 'ext-shared',
  apply(ctx) {
    ctx.get('capture')({ Service, Client });
  },
};
`,
      'utf8',
    );

    const hook = installSharedModules(pluginsDir);
    try {
      const ctx = new Context();
      let captured: { Service: unknown; Client: unknown } | undefined;
      ctx.provide('capture' as never, ((val: { Service: unknown; Client: unknown }) => {
        captured = val;
      }) as never);

      const loader = new PluginLoader(ctx, pluginsDir, { plugins: {} });
      loader.scan();
      const list = await loader.loadAll();

      assert.equal(list.length, 1);
      assert.equal(list[0].state, 'active', list[0].error);
      assert.ok(captured);
      assert.equal(captured.Service, Service);
      assert.equal(captured.Client, Client);

      await loader.unloadAll();
    } finally {
      hook.deregister();
    }
  });
});

describe('bot process IPC lifecycle', () => {
  const tmpDirs: string[] = [];

  after(() => {
    for (const dir of tmpDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('boots, sends ready with plugins, answers invite, and exits cleanly on shutdown', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'moddiscordbot-ipc-'));
    tmpDirs.push(dataDir);

    const child = fork(botEntry, [], {
      env: { ...process.env, MODDISCORDBOT_DATA: dataDir },
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    });

    const messages: BotMessage[] = [];
    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    const readyMsg = await new Promise<Extract<BotMessage, { type: 'ready' }>>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for ready. stderr: ${stderr}`)), 10000);
      child.on('message', (raw: unknown) => {
        const msg = raw as BotMessage;
        messages.push(msg);
        if (msg.type === 'ready') {
          clearTimeout(timer);
          resolve(msg);
        }
      });
      child.on('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Bot exited early with code ${String(code)}. stderr: ${stderr}`));
      });
    });

    assert.deepEqual(readyMsg.plugins, []);

    const inviteMsg = await new Promise<Extract<BotMessage, { type: 'invite' }>>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for invite')), 5000);
      child.on('message', (raw: unknown) => {
        const msg = raw as BotMessage;
        if (msg.type === 'invite') {
          clearTimeout(timer);
          resolve(msg);
        }
      });
      child.send({ type: 'invite' });
    });

    assert.equal(inviteMsg.url, null);

    const exitCode = await new Promise<number | null>((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error('Timed out waiting for shutdown exit'));
      }, 5000);
      child.on('exit', (code) => {
        clearTimeout(timer);
        resolve(code);
      });
      child.send({ type: 'shutdown' });
    });

    assert.equal(exitCode, 0);
  });
});
