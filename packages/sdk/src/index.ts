/**
 * Public API for ModDiscordBot plugins.
 *
 * Plugins import only from this package (and optionally `discord.js`).
 * At runtime the core maps both specifiers to its own copies, so every plugin
 * shares one Cordis instance and one discord.js instance.
 */
import { Context, Service } from 'cordis';
import type {
  ChatInputCommandInteraction,
  Client,
  RESTPostAPIChatInputApplicationCommandsJSONBody,
} from 'discord.js';

export { Context, Service };
export type { Fiber } from 'cordis';

/** Current plugin API version. A plugin whose `apiVersion` differs is not loaded. */
export const API_VERSION = 1;

/** Localized text: language tag -> text. `en` is required. */
export type LocalizedText = { en: string } & Record<string, string>;

/** Supported field types for a plugin's config schema (`'text'` is a multi-line string). */
export type ConfigFieldType = 'string' | 'text' | 'number' | 'boolean' | 'select';

/** A selectable option for a `'select'` config field. */
export interface ConfigSelectOption {
  /** Stored value for this option. */
  value: string;
  /** Localized label shown to the user. */
  label: LocalizedText;
}

/** Definition of a single configurable field in a plugin manifest. */
export interface ConfigField {
  /** Key under `plugins.<id>.config`. Matches `/^[A-Za-z_][A-Za-z0-9_]*$/`, unique in the schema. */
  key: string;
  /** Field value type (`'text'` is a multi-line string). */
  type: ConfigFieldType;
  /** Localized field label. */
  label: LocalizedText;
  /** Optional localized description shown as helper text. */
  description?: LocalizedText;
  /** Optional localized placeholder (`'string'`, `'text'`, or `'number'` only). */
  placeholder?: LocalizedText;
  /** Default value when unset; must match `type` (for `'select'`, one of `options` values). */
  default?: string | number | boolean;
  /** Disallow empty values (`'string'`, `'text'`, `'number'`, or `'select'` only). */
  required?: boolean;
  /** Minimum allowed value (`'number'` only). */
  min?: number;
  /** Maximum allowed value (`'number'` only). */
  max?: number;
  /** Require an integer value (`'number'` only). */
  integer?: boolean;
  /** Allowed options (`'select'` only; required, non-empty, unique `value` entries). */
  options?: ConfigSelectOption[];
}

/** Contents of a plugin's `plugin.json`. */
export interface PluginManifest {
  /** Lower-case id, `[a-z0-9-]+`. Also the folder name. */
  id: string;
  /** Semver. */
  version: string;
  /** Must equal API_VERSION. */
  apiVersion: number;
  /** Entry file relative to the plugin folder. Default `index.js`. */
  main?: string;
  name: LocalizedText;
  description: LocalizedText;
  author?: string;
  /** discord.js GatewayIntentBits names this plugin needs, e.g. `["Guilds", "GuildMessages"]`. */
  intents?: string[];
  /** discord.js PermissionFlagsBits names the bot needs in a guild, e.g. `["SendMessages"]`. */
  permissions?: string[];
  /** Other plugins this one needs: id -> semver range. */
  dependencies?: Record<string, string>;
  /** Optional schema declaring editable fields under `plugins.<id>.config`. */
  configSchema?: ConfigField[];
  /**
   * Optional localized note shown at the top of the plugin's settings dialog.
   * A plugin may declare only a note (no `configSchema`) to explain where its
   * settings live, e.g. a slash command.
   */
  settingsNote?: LocalizedText;
}

/** Connection state of the bot. */
export type BotStatus = 'stopped' | 'connecting' | 'online' | 'error';

/** Error codes reported to the host when the connection fails. */
export type BotErrorCode =
  | 'TOKEN_MISSING'
  | 'TOKEN_INVALID'
  | 'DISALLOWED_INTENTS'
  | 'NETWORK'
  | 'UNKNOWN';

export interface BotState {
  status: BotStatus;
  /** Set when status is `online`. */
  user?: { id: string; tag: string; avatarUrl: string | null };
  /** Set when status is `error`. */
  error?: { code: BotErrorCode; message: string };
}

/** A slash command handled by a plugin. */
export interface SlashCommand {
  /** Command definition as sent to Discord (use `SlashCommandBuilder#toJSON()`). */
  data: RESTPostAPIChatInputApplicationCommandsJSONBody;
  execute(interaction: ChatInputCommandInteraction): unknown | Promise<unknown>;
}

/**
 * The `discord` service, provided by the built-in discord plugin.
 * Plugins get it with `inject: ['discord']` and use it as `ctx.discord`.
 */
export interface DiscordService {
  /** The shared discord.js client. Listen to events with `ctx.discord.on(...)` so they are removed on unload. */
  readonly client: Client;
  /** Current connection state. */
  readonly state: BotState;
  /**
   * Register a slash command. Removed automatically when the calling plugin unloads.
   * Commands are deployed globally in one batch shortly after any change while online.
   */
  command(command: SlashCommand): () => void;
  /** Listen to a discord.js client event. Removed automatically when the calling plugin unloads. */
  on(event: string, listener: (...args: any[]) => unknown): () => void;
}

declare module 'cordis' {
  interface Context {
    discord: DiscordService;
    /**
     * App folders, provided by the core.
     * `data`: root data folder; a plugin keeps its files in `<data>/plugin-data/<id>/`.
     * `plugins`: installed plugins. `logs`: log files.
     */
    paths: { data: string; plugins: string; logs: string };
  }
}

/** A plugin entry module's default export. */
export interface PluginDefinition<C = any> {
  name: string;
  /** Services that must exist before `apply` runs, e.g. `['discord']`. */
  inject?: string[];
  apply(ctx: Context, config: C): unknown | Promise<unknown>;
}

/** Identity helper for plugin authors (gives typing in editors). */
export function definePlugin<C = any>(plugin: PluginDefinition<C>): PluginDefinition<C> {
  return plugin;
}

/** Messages of one language: key -> text with `{name}` placeholders. */
export type Messages = Record<string, string>;

/**
 * Map a Discord or system locale (`zh-TW`, `zh-HK`, `en-US`, ...) to one of the
 * available languages. Traditional Chinese locales map to `zh-TW`; anything unknown maps to `en`.
 */
export function pickLanguage(locale: string | null | undefined, available: string[]): string {
  if (locale) {
    if (available.includes(locale)) return locale;
    const lower = locale.toLowerCase();
    if (/^zh-(tw|hk|mo|hant)/.test(lower) && available.includes('zh-TW')) return 'zh-TW';
    const base = lower.split('-')[0];
    const match = available.find((l) => l.toLowerCase() === base);
    if (match) return match;
  }
  return 'en';
}

/**
 * Create a translator from language -> messages. `en` is the fallback for missing keys.
 *
 * ```js
 * const t = createTranslator({ en, 'zh-TW': zhTW })
 * t(interaction.locale, 'ticket.opened', { channel: '#ticket-0001' })
 * ```
 */
export function createTranslator(
  languages: { en: Messages } & Record<string, Messages>,
): (locale: string | null | undefined, key: string, vars?: Record<string, string | number>) => string {
  const available = Object.keys(languages);
  return (locale, key, vars) => {
    const lang = pickLanguage(locale, available);
    const text = languages[lang]?.[key] ?? languages.en[key] ?? key;
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all));
  };
}
