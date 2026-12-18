/** Store catalog published by the plugin repo's CI at the root of its `main` branch. */
export const DEFAULT_STORE_URL =
  'https://raw.githubusercontent.com/ddd000987/ModDiscordBot-plugins/main/index.json';

/**
 * Former default catalog URLs. Settings saved by older versions still hold them,
 * so they are mapped to the current default when settings are loaded.
 */
export const LEGACY_STORE_URLS: readonly string[] = [
  'https://github.com/ddd000987/ModDiscordBot-plugins/releases/download/store/index.json',
];
