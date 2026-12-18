import { Context, Service } from 'cordis';
import type {
  BotErrorCode,
  BotState,
  SlashCommand,
} from '@moddiscordbot/sdk';
import {
  Client,
  DiscordjsErrorCodes,
  Events,
  GatewayIntentBits,
  MessageFlags,
  Partials,
  PermissionFlagsBits,
} from 'discord.js';
import type { ClientOptions, Interaction } from 'discord.js';
import type { DiscordConfig, DiscordInternal } from './types.ts';

export type { DiscordConfig, DiscordInternal } from './types.ts';

const PRIVILEGED_INTENTS = ['MessageContent', 'GuildMembers', 'GuildPresences'] as const;

const NETWORK_ERROR_CODES = new Set([
  'ENOTFOUND',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ECONNRESET',
  'EAI_AGAIN',
]);

const DEFAULT_DEPLOY_DEBOUNCE_MS = 2000;

/**
 * Partials enabled by default so events for uncached objects still arrive:
 * reactions on messages sent before the bot started, and members leaving
 * who were never cached.
 */
export const DEFAULT_PARTIALS: readonly Partials[] = [
  Partials.Message,
  Partials.Reaction,
  Partials.User,
  Partials.GuildMember,
];

/** Factory signature for constructing a discord.js Client (injectable for tests). */
export type ClientFactory = (options: ClientOptions) => Client;

/** Extended configuration accepted by the discord service, including optional test hooks. */
export interface DiscordServiceConfig extends DiscordConfig {
  /** Custom client factory, primarily for testing without network access. */
  createClient?: ClientFactory;
  /** Debounce delay in milliseconds before deploying slash command changes. Defaults to 2000. */
  deployDebounceMs?: number;
}

/**
 * Resolve intent names into a deduplicated list of GatewayIntentBits values.
 * Always includes `Guilds`. Unknown names are logged via `warn` and skipped.
 */
export function resolveIntents(
  names: readonly string[],
  warn?: (message: string) => void,
): { bits: number[]; validNames: string[] } {
  const bitSet = new Set<number>([GatewayIntentBits.Guilds]);
  const validNameSet = new Set<string>(['Guilds']);
  const intentMap = GatewayIntentBits as unknown as Record<string, unknown>;

  for (const name of names) {
    if (Object.hasOwn(intentMap, name) && typeof intentMap[name] === 'number') {
      bitSet.add(intentMap[name]);
      validNameSet.add(name);
    } else {
      warn?.(`Unknown gateway intent "${name}" ignored.`);
    }
  }

  return {
    bits: [...bitSet],
    validNames: [...validNameSet],
  };
}

/**
 * Compute the combined permission bitfield from PermissionFlagsBits names.
 * Unknown names are skipped.
 */
export function computePermissionBits(permissions: readonly string[]): bigint {
  let bits = 0n;
  const flagMap = PermissionFlagsBits as unknown as Record<string, unknown>;

  for (const name of permissions) {
    if (!Object.hasOwn(flagMap, name)) continue;
    const value = flagMap[name];
    if (typeof value === 'bigint') {
      bits |= value;
    } else if (typeof value === 'number') {
      bits |= BigInt(value);
    }
  }

  return bits;
}

/**
 * Build an OAuth2 bot invite URL for the given application/client id and permission names.
 */
export function buildInviteUrl(clientId: string, permissions: readonly string[]): string {
  const bits = computePermissionBits(permissions);
  return (
    `https://discord.com/oauth2/authorize` +
    `?client_id=${encodeURIComponent(clientId)}` +
    `&scope=bot%20applications.commands` +
    `&permissions=${bits.toString(10)}`
  );
}

interface ErrorRecord {
  code?: unknown;
  closeCode?: unknown;
  status?: unknown;
  message?: unknown;
  cause?: unknown;
}

function collectErrorChain(err: unknown): ErrorRecord[] {
  const chain: ErrorRecord[] = [];
  const seen = new Set<unknown>();
  let current: unknown = err;

  while (current !== null && current !== undefined && !seen.has(current) && chain.length < 6) {
    seen.add(current);
    if (typeof current === 'object') {
      const rec = current as ErrorRecord;
      chain.push(rec);
      current = rec.cause;
    } else {
      chain.push({ message: String(current) });
      break;
    }
  }

  return chain;
}

/**
 * Map a Discord / network error to a user-facing BotErrorCode and short English message.
 */
export function classifyError(
  err: unknown,
  requestedIntents: readonly string[] = [],
): { code: BotErrorCode; message: string } {
  const chain = collectErrorChain(err);

  for (const item of chain) {
    if (
      item.code === DiscordjsErrorCodes.TokenInvalid ||
      item.status === 401
    ) {
      return {
        code: 'TOKEN_INVALID',
        message: 'Invalid bot token. Please check your token and try again.',
      };
    }
  }

  for (const item of chain) {
    const msg = typeof item.message === 'string' ? item.message.toLowerCase() : '';
    if (
      item.code === 4014 ||
      item.code === '4014' ||
      item.closeCode === 4014 ||
      item.code === DiscordjsErrorCodes.DisallowedIntents ||
      msg.includes('disallowed intent')
    ) {
      const requested = PRIVILEGED_INTENTS.filter((intent) => requestedIntents.includes(intent));
      const message =
        requested.length > 0
          ? `Disallowed privileged intents (${requested.join(', ')}). Enable them in the Discord Developer Portal.`
          : 'Disallowed privileged intents. Enable the required intents in the Discord Developer Portal.';
      return {
        code: 'DISALLOWED_INTENTS',
        message,
      };
    }
  }

  for (const item of chain) {
    const codeStr = typeof item.code === 'string' ? item.code : '';
    const msg = typeof item.message === 'string' ? item.message : '';
    const msgLower = msg.toLowerCase();

    const hasNetworkCode =
      NETWORK_ERROR_CODES.has(codeStr) ||
      codeStr.startsWith('UND_ERR_');

    const hasNetworkMessage =
      msgLower.includes('fetch failed') ||
      msg.includes('UND_ERR_') ||
      [...NETWORK_ERROR_CODES].some((code) => msg.includes(code));

    if (hasNetworkCode || hasNetworkMessage) {
      return {
        code: 'NETWORK',
        message: 'Unable to connect to Discord. Check your network connection and try again.',
      };
    }
  }

  const firstMessage = chain.find(
    (item) => typeof item.message === 'string' && item.message.trim().length > 0,
  )?.message;

  return {
    code: 'UNKNOWN',
    message:
      typeof firstMessage === 'string' && firstMessage.trim().length > 0
        ? firstMessage.trim()
        : 'An unexpected error occurred.',
  };
}

function statesEqual(a: BotState, b: BotState): boolean {
  if (a.status !== b.status) return false;
  if (a.user?.id !== b.user?.id || a.user?.tag !== b.user?.tag || a.user?.avatarUrl !== b.user?.avatarUrl) {
    return false;
  }
  if (a.error?.code !== b.error?.code || a.error?.message !== b.error?.message) {
    return false;
  }
  return true;
}

interface RegisteredListener {
  event: string;
  listener: (...args: any[]) => unknown;
}

/**
 * Built-in Cordis service managing the shared discord.js Client, connection lifecycle,
 * and slash command registry.
 */
export default class DiscordPlugin extends Service implements DiscordInternal {
  private _rootCtx: Context;
  private _logger: ReturnType<Context['logger']>;
  private _createClient: ClientFactory;
  private _intentBits: number[];
  private _requestedIntents: string[];
  private _deployDebounceMs: number;
  private _deployCommandsEnabled: boolean;

  private _client: Client;
  private _clientDestroyed = false;
  private _state: BotState = { status: 'stopped' };

  private _commands = new Map<string, SlashCommand>();
  private _listeners = new Set<RegisteredListener>();
  private _deployTimer: ReturnType<typeof setTimeout> | null = null;
  private _lastDeployedJson: string | null = null;

  private _sessionId = 0;
  private readonly _clientOptions: Partial<ClientOptions>;
  private _pendingStartResolve: (() => void) | null = null;

  constructor(ctx: Context, config: DiscordServiceConfig = { intents: [] }) {
    super(ctx, 'discord');

    this._rootCtx = ctx[Context.root];
    this._logger = ctx.logger('discord');
    this._createClient = config.createClient ?? ((options) => new Client(options));
    this._deployDebounceMs = config.deployDebounceMs ?? DEFAULT_DEPLOY_DEBOUNCE_MS;
    this._deployCommandsEnabled = config.deployCommands ?? true;
    this._clientOptions = config.clientOptions ?? {};

    const resolved = resolveIntents(config.intents ?? [], (msg) => this._logger.warn(msg));
    this._intentBits = resolved.bits;
    this._requestedIntents = resolved.validNames;

    this._client = this._buildClient();

    ctx.effect(() => () => this._dispose(), 'discord:service');
  }

  get client(): Client {
    return this._client;
  }

  get state(): BotState {
    return this._state;
  }

  async start(token: string): Promise<void> {
    if (this._state.status === 'connecting' || this._state.status === 'online') {
      await this.stop();
    }

    if (typeof token !== 'string' || token.trim() === '') {
      this._setState({
        status: 'error',
        error: {
          code: 'TOKEN_MISSING',
          message: 'Bot token is required.',
        },
      });
      return;
    }

    if (this._clientDestroyed) {
      this._client = this._buildClient();
      this._clientDestroyed = false;
    }

    const sessionId = ++this._sessionId;
    this._setState({ status: 'connecting' });

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (this._pendingStartResolve === finish) {
          this._pendingStartResolve = null;
        }
        resolve();
      };

      this._pendingStartResolve = finish;

      const onReady = () => {
        if (this._sessionId !== sessionId) return;
        finish();
      };

      this._client.once(Events.ClientReady, onReady);

      Promise.resolve()
        .then(() => this._client.login(token))
        .then(() => {
          // If ClientReady already fired synchronously during login, finish() was already called.
          if (this._sessionId !== sessionId) {
            this._client.off(Events.ClientReady, onReady);
            finish();
          }
        })
        .catch((err: unknown) => {
          this._client.off(Events.ClientReady, onReady);
          this._clientDestroyed = true;
          if (this._sessionId !== sessionId) {
            finish();
            return;
          }
          const classified = classifyError(err, this._requestedIntents);
          this._logger.error('Failed to log in to Discord:', err);
          this._setState({ status: 'error', error: classified });
          finish();
        });
    });
  }

  async stop(): Promise<void> {
    this._sessionId++;
    this._clearDeployTimer();
    this._lastDeployedJson = null;

    if (this._pendingStartResolve) {
      const resolve = this._pendingStartResolve;
      this._pendingStartResolve = null;
      resolve();
    }

    if (!this._clientDestroyed) {
      this._clientDestroyed = true;
      try {
        await this._client.destroy();
      } catch (err) {
        this._logger.warn('Error while destroying Discord client:', err);
      }
    }

    this._setState({ status: 'stopped' });
  }

  command(cmd: SlashCommand): () => void {
    const name = cmd.data.name;
    return this.ctx.effect(() => {
      if (this._commands.has(name)) {
        throw new Error(`Duplicate slash command "${name}".`);
      }
      this._commands.set(name, cmd);
      this._scheduleDeploy();
      return () => {
        if (this._commands.get(name) === cmd) {
          this._commands.delete(name);
          this._scheduleDeploy();
        }
      };
    }, `discord:command:${name}`);
  }

  on(event: string, listener: (...args: any[]) => unknown): () => void {
    return this.ctx.effect(() => {
      const entry: RegisteredListener = { event, listener };
      this._listeners.add(entry);
      this._client.on(event, listener);
      return () => {
        this._listeners.delete(entry);
        this._client.off(event, listener);
      };
    }, `discord:on:${event}`);
  }

  inviteUrl(permissions: string[]): string | null {
    const id = this._client.application?.id ?? this._client.user?.id ?? null;
    if (!id) return null;
    return buildInviteUrl(id, permissions);
  }

  private _buildClient(): Client {
    const client = this._createClient({
      partials: [...DEFAULT_PARTIALS],
      ...this._clientOptions,
      intents: this._intentBits,
    });
    this._attachInternalListeners(client);
    for (const entry of this._listeners) {
      client.on(entry.event, entry.listener);
    }
    return client;
  }

  private _attachInternalListeners(client: Client): void {
    client.on(Events.ClientReady, () => {
      if (client !== this._client) return;
      this._setState({
        status: 'online',
        user: this._extractUser(client),
      });
      this._clearDeployTimer();
      if (this._deployCommandsEnabled) {
        void this._deployCommands();
      }
    });

    client.on(Events.ShardDisconnect, () => {
      if (client !== this._client) return;
      if (this._state.status === 'online') {
        this._setState({ status: 'connecting' });
      }
    });

    client.on(Events.ShardReconnecting, () => {
      if (client !== this._client) return;
      if (this._state.status === 'online') {
        this._setState({ status: 'connecting' });
      }
    });

    client.on(Events.ShardResume, () => {
      if (client !== this._client) return;
      if (this._state.status === 'connecting' && client.user) {
        this._setState({
          status: 'online',
          user: this._extractUser(client),
        });
      }
    });

    client.on(Events.ShardReady, () => {
      if (client !== this._client) return;
      if (this._state.status === 'connecting' && client.user) {
        this._setState({
          status: 'online',
          user: this._extractUser(client),
        });
      }
    });

    client.on(Events.Invalidated, () => {
      if (client !== this._client) return;
      this._setState({
        status: 'error',
        error: {
          code: 'UNKNOWN',
          message: 'Discord session was invalidated.',
        },
      });
      if (this._pendingStartResolve) {
        const resolve = this._pendingStartResolve;
        this._pendingStartResolve = null;
        resolve();
      }
    });

    client.on(Events.Error, (err: unknown) => {
      if (client !== this._client) return;
      this._logger.error('Discord client error:', err);
    });

    client.on(Events.ShardError, (err: unknown) => {
      if (client !== this._client) return;
      this._logger.error('Discord shard error:', err);
    });

    client.on(Events.InteractionCreate, (interaction: Interaction) => {
      if (client !== this._client) return;
      void this._handleInteraction(interaction);
    });
  }

  private _extractUser(client: Client): { id: string; tag: string; avatarUrl: string | null } {
    const user = client.user;
    if (!user) {
      return { id: '', tag: '', avatarUrl: null };
    }
    const avatarUrl = typeof user.displayAvatarURL === 'function' ? user.displayAvatarURL() : null;
    return {
      id: user.id,
      tag: user.tag,
      avatarUrl: avatarUrl || null,
    };
  }

  private _setState(next: BotState): void {
    if (statesEqual(this._state, next)) return;
    this._state = next;
    this._rootCtx.emit('discord/state', next);
  }

  private _scheduleDeploy(): void {
    if (!this._deployCommandsEnabled) return;
    if (this._state.status !== 'online') return;
    this._clearDeployTimer();
    this._deployTimer = setTimeout(() => {
      this._deployTimer = null;
      void this._deployCommands();
    }, this._deployDebounceMs);
    this._deployTimer.unref?.();
  }

  private _clearDeployTimer(): void {
    if (this._deployTimer !== null) {
      clearTimeout(this._deployTimer);
      this._deployTimer = null;
    }
  }

  private async _deployCommands(): Promise<void> {
    if (!this._deployCommandsEnabled) return;
    if (this._state.status !== 'online') return;
    const app = this._client.application;
    if (!app?.commands) {
      this._logger.warn('Cannot deploy slash commands: application commands manager is unavailable.');
      return;
    }

    const sorted = [...this._commands.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, cmd]) => cmd.data);

    const serialized = JSON.stringify(sorted);
    if (serialized === this._lastDeployedJson) {
      return;
    }

    try {
      await app.commands.set(sorted);
      this._lastDeployedJson = serialized;
    } catch (err) {
      this._logger.error('Failed to deploy slash commands:', err);
    }
  }

  private async _handleInteraction(interaction: Interaction): Promise<void> {
    if (!interaction.isChatInputCommand()) return;

    const cmd = this._commands.get(interaction.commandName);
    if (!cmd) return;

    try {
      await cmd.execute(interaction);
    } catch (err) {
      this._logger.error(`Slash command "/${interaction.commandName}" failed:`, err);
      const payload = {
        content: 'Something went wrong.',
        flags: MessageFlags.Ephemeral,
      } as const;
      try {
        if (interaction.replied || interaction.deferred) {
          await interaction.followUp(payload);
        } else {
          await interaction.reply(payload);
        }
      } catch (replyErr) {
        this._logger.error('Failed to send error reply for interaction:', replyErr);
      }
    }
  }

  private async _dispose(): Promise<void> {
    this._sessionId++;
    this._clearDeployTimer();
    this._lastDeployedJson = null;

    if (this._pendingStartResolve) {
      const resolve = this._pendingStartResolve;
      this._pendingStartResolve = null;
      resolve();
    }

    if (!this._clientDestroyed) {
      this._clientDestroyed = true;
      try {
        await this._client.destroy();
      } catch (err) {
        this._logger.warn('Error while destroying Discord client during dispose:', err);
      }
    }
  }
}
