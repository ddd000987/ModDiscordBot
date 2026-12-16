import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';

export interface PluginConfigEntry {
  enabled?: boolean;
  config?: Record<string, unknown>;
}

export interface AppConfig {
  plugins: Record<string, PluginConfigEntry>;
}

export interface ResolvedPluginConfig {
  enabled: boolean;
  config: Record<string, unknown>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Load `<dataDir>/config.yml`. Missing file returns an empty config.
 * Invalid YAML logs a warning and returns an empty config.
 */
export function loadConfig(dataDir: string, onWarn?: (message: string) => void): AppConfig {
  const filePath = path.join(dataDir, 'config.yml');
  let raw: string;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { plugins: {} };
    }
    const message = err instanceof Error ? err.message : String(err);
    onWarn?.(`Failed to read ${filePath}: ${message}`);
    return { plugins: {} };
  }

  let parsed: unknown;
  try {
    parsed = parse(raw);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    onWarn?.(`Invalid YAML in ${filePath}: ${message}`);
    return { plugins: {} };
  }

  if (parsed === null || parsed === undefined) {
    return { plugins: {} };
  }

  if (!isPlainObject(parsed)) {
    onWarn?.(`Invalid config in ${filePath}: expected an object at root`);
    return { plugins: {} };
  }

  const pluginsRaw = parsed.plugins;
  if (pluginsRaw === undefined || pluginsRaw === null) {
    return { plugins: {} };
  }

  if (!isPlainObject(pluginsRaw)) {
    onWarn?.(`Invalid config in ${filePath}: "plugins" must be a mapping`);
    return { plugins: {} };
  }

  const plugins: Record<string, PluginConfigEntry> = {};
  for (const [id, entry] of Object.entries(pluginsRaw)) {
    if (entry === undefined || entry === null) {
      plugins[id] = {};
      continue;
    }
    if (!isPlainObject(entry)) {
      onWarn?.(`Invalid config for plugin "${id}" in ${filePath}: expected an object`);
      continue;
    }
    const resolved: PluginConfigEntry = {};
    if (typeof entry.enabled === 'boolean') {
      resolved.enabled = entry.enabled;
    }
    if (isPlainObject(entry.config)) {
      resolved.config = entry.config;
    }
    plugins[id] = resolved;
  }

  return { plugins };
}

/** Return normalized `{ enabled, config }` for a plugin id (enabled defaults to true). */
export function getPluginConfig(appConfig: AppConfig, id: string): ResolvedPluginConfig {
  const entry = appConfig.plugins[id];
  return {
    enabled: entry?.enabled ?? true,
    config: entry?.config ?? {},
  };
}
