import { Options, PermissionFlagsBits, type ClientOptions } from 'discord.js';
import type { BotState } from '@moddiscordbot/sdk';
import type { PluginInfo } from './protocol.ts';

/**
 * Settings for running the bot without a host process (e.g. on a hosting panel).
 * Read from environment variables once at startup.
 */
export interface HeadlessOptions {
  /** Token to log in with right after plugins load. */
  token: string | null;
  /** Trim discord.js caches for small memory limits. */
  lowMemory: boolean;
}

export function readHeadlessOptions(env: NodeJS.ProcessEnv = process.env): HeadlessOptions {
  const token = env.DISCORD_TOKEN?.trim() ?? '';
  return {
    token: token.length > 0 ? token : null,
    lowMemory: env.MODDISCORDBOT_LOW_MEMORY === '1',
  };
}

/** Cap discord.js caches that grow without bound but that plugins rarely read. */
export function lowMemoryClientOptions(): Partial<ClientOptions> {
  return {
    makeCache: Options.cacheWithLimits({
      ...Options.DefaultMakeCacheSettings,
      MessageManager: 50,
      PresenceManager: 0,
    }),
    sweepers: {
      ...Options.DefaultSweeperSettings,
      messages: { interval: 3_600, lifetime: 1_800 },
    },
  };
}

export function formatPluginList(plugins: PluginInfo[]): string {
  if (plugins.length === 0) return 'Loaded plugins: (none)';
  const lines = plugins.map((p) => {
    const detail = p.error ? ` - ${p.error}` : '';
    return `  - ${p.id}@${p.version} [${p.state}]${detail}`;
  });
  return `Loaded plugins:\n${lines.join('\n')}`;
}

export function formatState(state: BotState): string {
  if (state.status === 'online' && state.user) {
    return `Online as ${state.user.tag} (${state.user.id})`;
  }
  if (state.status === 'error' && state.error) {
    return `Error [${state.error.code}] ${state.error.message}`;
  }
  return `State: ${state.status}`;
}

/** Permission names from `required` that are not set in the `granted` bitfield. Unknown names are ignored. */
export function findMissingPermissions(required: readonly string[], granted: bigint): string[] {
  const flags = PermissionFlagsBits as Record<string, bigint>;
  if ((granted & PermissionFlagsBits.Administrator) !== 0n) return [];
  return required.filter((name) => Object.hasOwn(flags, name) && (granted & flags[name]!) === 0n);
}

/** Console warning for a server where the bot lacks permissions its plugins declared. */
export function formatMissingPermissions(
  guild: { id: string; name: string },
  missing: readonly string[],
  inviteUrl: string | null,
): string {
  const fix = inviteUrl
    ? `Re-invite the bot with this link to grant them (it stays in the server): ${inviteUrl}`
    : 'Grant them to the bot\'s role in Server Settings → Roles.';
  return `Server "${guild.name}" (${guild.id}) is missing permissions needed by plugins: ${missing.join(', ')}. ${fix}`;
}
