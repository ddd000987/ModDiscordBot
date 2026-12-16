import fs from 'node:fs';
import path from 'node:path';
import util from 'node:util';
import type { Context } from '@moddiscordbot/sdk';
import type { HostChannel } from './channel.ts';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface AppLogger {
  log(level: LogLevel, scope: string, message: string): void;
  debug(scope: string, message: string): void;
  info(scope: string, message: string): void;
  warn(scope: string, message: string): void;
  error(scope: string, message: string): void;
  close(): void;
}

const MAX_LOG_BYTES = 5 * 1024 * 1024;

function rotateIfNeeded(logFile: string, backupFile: string): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(logFile);
  } catch {
    return;
  }

  if (stat.size > MAX_LOG_BYTES) {
    fs.rmSync(backupFile, { force: true });
    fs.renameSync(logFile, backupFile);
  }
}

/**
 * Create the core file + stdout + host-IPC logger.
 * Rotates `<logsDir>/bot.log` to `bot.1.log` at startup if it exceeds 5 MB.
 */
export function createLogger(logsDir: string, channel?: HostChannel): AppLogger {
  fs.mkdirSync(logsDir, { recursive: true });
  const logFile = path.join(logsDir, 'bot.log');
  const backupFile = path.join(logsDir, 'bot.1.log');

  rotateIfNeeded(logFile, backupFile);

  const stream = fs.createWriteStream(logFile, { flags: 'a', encoding: 'utf8' });

  const log = (level: LogLevel, scope: string, message: string): void => {
    const line = `${new Date().toISOString()} [${level}] ${scope}: ${message}`;
    stream.write(`${line}\n`);
    process.stdout.write(`${line}\n`);
    if (channel && !channel.isStandalone) {
      channel.send({ type: 'log', level, scope, message });
    }
  };

  return {
    log,
    debug(scope, message) {
      log('debug', scope, message);
    },
    info(scope, message) {
      log('info', scope, message);
    },
    warn(scope, message) {
      log('warn', scope, message);
    },
    error(scope, message) {
      log('error', scope, message);
    },
    close() {
      stream.end();
    },
  };
}

/** Route Cordis `ctx.logger` records into `AppLogger`. */
export function attachCordisLogger(ctx: Context, logger: AppLogger): () => void {
  const dispose = ctx.logger.exporter({
    colors: false,
    export(record) {
      const message = util.format(...record.args);
      logger.log(record.type, record.name, message);
    },
  });
  return () => {
    dispose();
  };
}
