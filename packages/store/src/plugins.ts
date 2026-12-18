import fs from 'node:fs';
import path from 'node:path';
import {
  getPluginConfig,
  loadConfig,
  validateManifest,
  type PluginInfo,
} from '@moddiscordbot/core';
import type { InstalledPlugin } from '../shared/types.ts';

/**
 * Scan `<dataDir>/plugins/*`, validate each `plugin.json` with core's
 * `validateManifest`, and merge with the bot's runtime `PluginInfo[]` states.
 */
export function listInstalledPlugins(
  dataDir: string,
  runtimePlugins: readonly PluginInfo[],
): InstalledPlugin[] {
  const pluginsDir = path.join(dataDir, 'plugins');
  if (!fs.existsSync(pluginsDir)) {
    return [];
  }

  const config = loadConfig(dataDir);
  const runtimeById = new Map(runtimePlugins.map((p) => [p.id, p]));
  const entries = fs.readdirSync(pluginsDir, { withFileTypes: true });
  const results: InstalledPlugin[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.')) {
      continue;
    }
    if (!entry.isDirectory() && !entry.isSymbolicLink()) {
      continue;
    }

    const folderName = entry.name;
    const folderPath = path.join(pluginsDir, folderName);
    try {
      if (!fs.statSync(folderPath).isDirectory()) {
        continue;
      }
    } catch {
      continue;
    }

    const manifestPath = path.join(folderPath, 'plugin.json');
    const resolvedConfig = getPluginConfig(config, folderName);
    const runtime = runtimeById.get(folderName);

    try {
      const rawText = fs.readFileSync(manifestPath, 'utf8');
      const parsed: unknown = JSON.parse(rawText);
      const manifest = validateManifest(parsed, folderName);

      const pluginConfig = getPluginConfig(config, manifest.id);
      const enabled = config.invalid ? false : pluginConfig.enabled;
      const state = config.invalid
        ? 'failed'
        : (runtime?.state ?? (enabled ? 'pending' : 'disabled'));
      const error = config.invalid ?? runtime?.error;

      results.push({
        id: manifest.id,
        version: manifest.version,
        name: manifest.name,
        description: manifest.description,
        author: manifest.author,
        intents: manifest.intents,
        permissions: manifest.permissions,
        dependencies: manifest.dependencies,
        enabled,
        state,
        error,
        configSchema: manifest.configSchema,
        settingsNote: manifest.settingsNote,
        config: config.invalid ? {} : pluginConfig.config,
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      results.push({
        id: folderName,
        version: runtime?.version ?? '',
        name: { en: folderName },
        description: { en: '' },
        enabled: config.invalid ? false : resolvedConfig.enabled,
        state: 'failed',
        error: runtime?.error ?? reason,
        invalidManifest: true,
        config: config.invalid ? {} : resolvedConfig.config,
      });
    }
  }

  results.sort((a, b) => a.id.localeCompare(b.id));
  return results;
}
