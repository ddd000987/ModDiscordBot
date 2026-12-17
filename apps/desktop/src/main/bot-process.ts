import { utilityProcess, type UtilityProcess } from 'electron';
import type { BotMessage, HostMessage, PluginInfo } from '@moddiscordbot/core/protocol';
import type { DesktopBotState, LogEntry } from '../shared/types.ts';
import { HEALTHY_UPTIME_MS } from './crash-guard.ts';
import { CrashPolicy } from './crash-policy.ts';

const MAX_LOG_ENTRIES = 500;
const SHUTDOWN_TIMEOUT_MS = 5_000;

export interface BotProcessOptions {
  botPath: string;
  dataDir: string;
  safeMode?: boolean;
  healthyUptimeMs?: number;
  getToken: () => string | null;
  getAutoConnect: () => boolean;
  onStateChange: (state: DesktopBotState) => void;
  onPluginsChange: (plugins: PluginInfo[]) => void;
  onLog: (entry: LogEntry) => void;
  onReady?: (plugins: PluginInfo[], configError?: string) => void;
  onHealthy?: () => void;
  /**
   * Called on unexpected exit. Return `true` if the host handled the crash
   * (e.g. crash guard disabled plugins and triggered a restart).
   */
  onCrash?: (code: number | null) => boolean | void;
}

export class BotProcessManager {
  private readonly options: BotProcessOptions;
  private readonly crashPolicy = new CrashPolicy();
  private proc: UtilityProcess | null = null;
  private state: DesktopBotState = { status: 'stopped' };
  private plugins: PluginInfo[] = [];
  private configError: string | null = null;
  private logs: LogEntry[] = [];
  private ready = false;
  private stopping = false;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private healthyTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingInviteResolvers: Array<(url: string | null) => void> = [];
  private pendingStartToken: string | null = null;

  constructor(options: BotProcessOptions) {
    this.options = options;
  }

  getState(): DesktopBotState {
    return this.state;
  }

  getPlugins(): PluginInfo[] {
    return this.plugins;
  }

  getConfigError(): string | null {
    return this.configError;
  }

  getLogs(): LogEntry[] {
    return [...this.logs];
  }

  start(): void {
    if (this.proc) return;
    this.stopping = false;
    this.spawn();
  }

  connect(tokenOverride?: string): void {
    const token = tokenOverride ?? this.options.getToken();
    if (!token) {
      this.setState({
        status: 'error',
        error: { code: 'TOKEN_MISSING', message: 'No bot token is configured.' },
      });
      return;
    }

    if (!this.proc) {
      this.pendingStartToken = token;
      this.crashPolicy.reset();
      this.clearRestartTimer();
      this.stopping = false;
      this.spawn();
      return;
    }

    if (!this.ready) {
      this.pendingStartToken = token;
      return;
    }

    this.send({ type: 'start', token });
  }

  disconnect(): void {
    this.pendingStartToken = null;
    if (this.proc && this.ready) {
      this.send({ type: 'stop' });
    } else {
      this.setState({ status: 'stopped' });
    }
  }

  retry(): void {
    this.crashPolicy.reset();
    this.clearRestartTimer();
    if (!this.proc) {
      this.stopping = false;
      this.spawn();
      return;
    }
    const token = this.options.getToken();
    if (token) {
      this.connect(token);
    } else {
      this.setState({ status: 'stopped' });
    }
  }

  requestInvite(): Promise<string | null> {
    if (!this.proc || !this.ready || this.state.status !== 'online') {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.pendingInviteResolvers.indexOf(done);
        if (idx >= 0) this.pendingInviteResolvers.splice(idx, 1);
        resolve(null);
      }, 5_000);

      const done = (url: string | null) => {
        clearTimeout(timer);
        resolve(url);
      };

      this.pendingInviteResolvers.push(done);
      this.send({ type: 'invite' });
    });
  }

  restartNow(): void {
    this.crashPolicy.reset();
    this.clearRestartTimer();
    this.clearHealthyTimer();
    this.stopping = false;
    if (!this.proc) {
      this.spawn();
    }
  }

  async stop(): Promise<void> {
    this.stopping = true;
    this.pendingStartToken = null;
    this.clearRestartTimer();
    this.clearHealthyTimer();

    const proc = this.proc;
    if (!proc) {
      this.setState({ status: 'stopped' });
      return;
    }

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(killTimer);
        resolve();
      };

      const killTimer = setTimeout(() => {
        this.pushLog('warn', 'host', 'Bot process did not exit within 5s; forcing termination.');
        try {
          proc.kill();
        } catch {
          // Process already exited
        }
        finish();
      }, SHUTDOWN_TIMEOUT_MS);

      proc.once('exit', finish);
      try {
        proc.postMessage({ type: 'shutdown' } satisfies HostMessage);
      } catch {
        try {
          proc.kill();
        } catch {
          // Ignore
        }
        finish();
      }
    });

    this.proc = null;
    this.ready = false;
    this.setState({ status: 'stopped' });
  }

  private spawn(): void {
    this.clearRestartTimer();
    this.clearHealthyTimer();
    this.ready = false;
    this.configError = null;
    this.setState({ status: 'stopped' });

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      MODDISCORDBOT_DATA: this.options.dataDir,
    };
    if (this.options.safeMode) {
      env.MODDISCORDBOT_SAFE_MODE = '1';
    } else {
      delete env.MODDISCORDBOT_SAFE_MODE;
    }

    const proc = utilityProcess.fork(this.options.botPath, [], {
      env,
      stdio: 'pipe',
    });

    this.proc = proc;

    proc.stdout?.on('data', (chunk: Buffer) => {
      for (const line of chunk.toString('utf8').split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed) this.pushLog('info', 'process', trimmed);
      }
    });

    proc.stderr?.on('data', (chunk: Buffer) => {
      for (const line of chunk.toString('utf8').split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed) this.pushLog('error', 'process', trimmed);
      }
    });

    proc.on('message', (raw: unknown) => {
      if (proc !== this.proc) return;
      this.handleMessage(raw as BotMessage);
    });

    proc.on('exit', (code) => {
      if (proc !== this.proc) return;
      this.proc = null;
      this.ready = false;
      this.clearHealthyTimer();
      this.flushPendingInvites(null);

      if (this.stopping) {
        return;
      }

      const message = `Bot process exited unexpectedly (code ${String(code)})`;
      this.pushLog('error', 'host', message);
      this.setState({
        status: 'error',
        error: { code: 'BOT_CRASHED', message },
      });

      if (this.options.onCrash?.(code ?? null) === true) {
        return;
      }

      const decision = this.crashPolicy.onCrash();
      if (decision.shouldRestart) {
        this.pushLog(
          'info',
          'host',
          `Restarting bot process in ${Math.round(decision.delayMs / 1000)}s...`,
        );
        this.restartTimer = setTimeout(() => {
          this.restartTimer = null;
          if (!this.stopping) {
            this.spawn();
          }
        }, decision.delayMs);
      } else {
        this.pushLog(
          'warn',
          'host',
          'Bot process crashed repeatedly within 60s. Waiting for manual retry.',
        );
      }
    });
  }

  private handleMessage(msg: BotMessage): void {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.type) {
      case 'ready': {
        this.ready = true;
        this.plugins = msg.plugins;
        this.configError = msg.configError ?? null;
        this.options.onPluginsChange(this.plugins);
        this.options.onReady?.(this.plugins, msg.configError);

        if (!this.options.safeMode && !this.configError && this.options.onHealthy) {
          this.clearHealthyTimer();
          const uptimeMs = this.options.healthyUptimeMs ?? HEALTHY_UPTIME_MS;
          this.healthyTimer = setTimeout(() => {
            this.healthyTimer = null;
            if (this.proc && this.ready && !this.stopping) {
              this.options.onHealthy?.();
            }
          }, uptimeMs);
        }

        const tokenToUse =
          this.pendingStartToken ?? (this.options.getAutoConnect() ? this.options.getToken() : null);
        this.pendingStartToken = null;

        if (tokenToUse) {
          this.send({ type: 'start', token: tokenToUse });
        }
        break;
      }
      case 'state':
        this.setState(msg.state);
        break;
      case 'plugins':
        this.plugins = msg.plugins;
        this.options.onPluginsChange(this.plugins);
        break;
      case 'invite':
        this.flushPendingInvites(msg.url);
        break;
      case 'log':
        this.pushLog(msg.level, msg.scope, msg.message);
        break;
    }
  }

  private send(message: HostMessage): void {
    if (!this.proc) return;
    try {
      this.proc.postMessage(message);
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      this.pushLog('error', 'host', `Failed to send message to bot: ${text}`);
    }
  }

  private setState(next: DesktopBotState): void {
    this.state = next;
    this.options.onStateChange(next);
  }

  private pushLog(level: LogEntry['level'], scope: string, message: string): void {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      scope,
      message,
    };
    this.logs.push(entry);
    if (this.logs.length > MAX_LOG_ENTRIES) {
      this.logs.splice(0, this.logs.length - MAX_LOG_ENTRIES);
    }
    this.options.onLog(entry);
  }

  private flushPendingInvites(url: string | null): void {
    const resolvers = this.pendingInviteResolvers.splice(0);
    for (const resolve of resolvers) {
      resolve(url);
    }
  }

  private clearRestartTimer(): void {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private clearHealthyTimer(): void {
    if (this.healthyTimer) {
      clearTimeout(this.healthyTimer);
      this.healthyTimer = null;
    }
  }
}
