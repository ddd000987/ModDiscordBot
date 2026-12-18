import type { ClientOptions } from 'discord.js';
import type { BotState, DiscordService } from '@moddiscordbot/sdk';

/** Config the core passes to the built-in discord plugin. */
export interface DiscordConfig {
  /** GatewayIntentBits names gathered from every loaded plugin's manifest. `Guilds` is always added. */
  intents: string[];
  /** Whether to deploy slash commands to Discord. Defaults to true. */
  deployCommands?: boolean;
  /** Extra discord.js client options (cache limits, sweepers...). `intents` is always set from `intents`. */
  clientOptions?: Partial<ClientOptions>;
}

/** The discord service as the core sees it: the public API plus connection control. */
export interface DiscordInternal extends DiscordService {
  /** Log in. Resolves once the state is `online` or `error`. */
  start(token: string): Promise<void>;
  /** Log out and go to `stopped`. Safe to call in any state. */
  stop(): Promise<void>;
  /**
   * OAuth2 invite URL for this bot with the given PermissionFlagsBits names.
   * Returns null when the application id is unknown (never logged in).
   */
  inviteUrl(permissions: string[]): string | null;
}

declare module 'cordis' {
  interface Events {
    /** Emitted on the root context whenever the connection state changes. */
    'discord/state'(state: BotState): void;
  }
}
