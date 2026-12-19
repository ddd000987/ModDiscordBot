import path from 'node:path';

export type { BotMessage, HostMessage, PluginInfo, PluginState } from './protocol.ts';
export type { BotState, ConfigField, LocalizedText } from '@moddiscordbot/sdk';
export { createChannel, type HostChannel } from './channel.ts';
export {
  getPluginConfig,
  loadConfig,
  type AppConfig,
  type PluginConfigEntry,
  type ResolvedPluginConfig,
} from './config.ts';
export { PluginLoader, satisfiesVersion } from './loader.ts';
export { attachCordisLogger, createLogger, type AppLogger, type LogLevel } from './logger.ts';
export { validateManifest } from './manifest.ts';
export { resolvePaths, type AppPaths } from './paths.ts';
export { applyConfigDefaults, validateConfigValues } from './plugin-config.ts';
export { installSharedModules } from './shared-modules.ts';

/** Absolute path to the bot process entry script (`packages/core/src/bot.ts`). */
export const botEntry = path.resolve(import.meta.dirname, 'bot.ts');
