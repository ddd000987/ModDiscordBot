import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { Context } from 'cordis';
import type { HostChannel } from '../src/channel.ts';
import { attachCordisLogger, createLogger } from '../src/logger.ts';
import { resolvePaths } from '../src/paths.ts';
import type { BotMessage } from '../src/protocol.ts';

describe('paths and logger', () => {
  const tmpDirs: string[] = [];

  function makeTempDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moddiscordbot-log-'));
    tmpDirs.push(dir);
    return dir;
  }

  after(() => {
    for (const dir of tmpDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('resolvePaths creates data, plugins, and logs folders', () => {
    const base = makeTempDir();
    const target = path.join(base, 'app-data');
    const paths = resolvePaths(target);
    assert.equal(fs.existsSync(paths.data), true);
    assert.equal(fs.existsSync(paths.plugins), true);
    assert.equal(fs.existsSync(paths.logs), true);
  });

  it('rotates bot.log > 5 MB at startup and forwards logs to host channel and Cordis', async () => {
    const logsDir = makeTempDir();
    const logFile = path.join(logsDir, 'bot.log');
    const backupFile = path.join(logsDir, 'bot.1.log');

    // Write > 5 MB to trigger startup rotation
    fs.writeFileSync(logFile, Buffer.alloc(5 * 1024 * 1024 + 16, 'x'));

    const sent: BotMessage[] = [];
    const fakeChannel: HostChannel = {
      isStandalone: false,
      send(msg) {
        sent.push(msg);
      },
      onMessage() {
        return () => {};
      },
      onDisconnect() {
        return () => {};
      },
    };

    const logger = createLogger(logsDir, fakeChannel);
    assert.equal(fs.existsSync(backupFile), true);
    assert.ok(fs.statSync(backupFile).size > 5 * 1024 * 1024);

    logger.info('core', 'hello world');

    const ctx = new Context();
    const dispose = attachCordisLogger(ctx, logger);
    ctx.logger('sample').warn('from cordis %d', 7);
    dispose();

    logger.close();
    // Wait briefly for write stream to flush
    await new Promise((r) => setTimeout(r, 50));

    const content = fs.readFileSync(logFile, 'utf8');
    assert.match(content, /\[info\] core: hello world/);
    assert.match(content, /\[warn\] sample: from cordis 7/);

    assert.deepEqual(sent, [
      { type: 'log', level: 'info', scope: 'core', message: 'hello world' },
      { type: 'log', level: 'warn', scope: 'sample', message: 'from cordis 7' },
    ]);
  });
});
