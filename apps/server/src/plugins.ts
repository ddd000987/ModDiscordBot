import {
  DEFAULT_STORE_URL,
  isNewerVersion,
  listInstalledPlugins,
  PluginInstaller,
  StoreCatalogClient,
  type FetchLike,
  type StoreCatalog,
} from '@moddiscordbot/store';

export type SyncLog = (level: 'info' | 'warn' | 'error', message: string) => void;

const PLUGIN_ID = /^[a-z0-9][a-z0-9-]*$/;

/** Parse `PLUGINS` (comma or whitespace separated) into unique plugin ids. Invalid ids are reported. */
export function parsePluginList(value: string | undefined, log?: SyncLog): string[] {
  const ids: string[] = [];
  for (const raw of (value ?? '').split(/[\s,]+/)) {
    const id = raw.trim().toLowerCase();
    if (!id) continue;
    if (!PLUGIN_ID.test(id)) {
      log?.('warn', `Ignoring "${raw}" in PLUGINS: not a valid plugin id.`);
      continue;
    }
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

export type SyncAction =
  | { id: string; action: 'install' }
  | { id: string; action: 'update'; from: string; to: string }
  | { id: string; action: 'current'; version: string }
  | { id: string; action: 'outdated'; version: string; latest: string }
  | { id: string; action: 'missing' };

/** Decide what to do for each requested plugin, given the catalog and what is installed. */
export function planSync(
  ids: readonly string[],
  catalog: StoreCatalog,
  installed: ReadonlyMap<string, string | null>,
  autoUpdate: boolean,
): SyncAction[] {
  const byId = new Map(catalog.plugins.map((p) => [p.id, p]));
  return ids.map((id): SyncAction => {
    const entry = byId.get(id);
    if (!entry) return { id, action: 'missing' };
    const local = installed.get(id);
    if (local === undefined || local === null) return { id, action: 'install' };
    if (!isNewerVersion(entry.version, local)) return { id, action: 'current', version: local };
    if (!autoUpdate) return { id, action: 'outdated', version: local, latest: entry.version };
    return { id, action: 'update', from: local, to: entry.version };
  });
}

export interface SyncOptions {
  dataDir: string;
  ids: readonly string[];
  autoUpdate: boolean;
  storeUrl?: string;
  fetchFn?: FetchLike;
  log: SyncLog;
}

/**
 * Install missing plugins from the store and update outdated ones.
 * Never throws: when the store is unreachable the bot starts with what is installed.
 */
export async function syncPlugins(options: SyncOptions): Promise<void> {
  const { dataDir, ids, autoUpdate, log } = options;
  if (ids.length === 0) return;
  const fetchFn = options.fetchFn ?? (globalThis.fetch as unknown as FetchLike);

  const client = new StoreCatalogClient({ dataDir, fetchFn, onLog: () => {} });
  const { catalog, error } = await client.fetch(options.storeUrl ?? DEFAULT_STORE_URL);
  if (!catalog || error) {
    log('warn', `Could not reach the plugin store (${error ?? 'no catalog'}); starting with installed plugins.`);
    return;
  }

  const installed = new Map<string, string | null>();
  for (const plugin of listInstalledPlugins(dataDir, [])) {
    installed.set(plugin.id, plugin.invalidManifest ? null : plugin.version);
  }

  const installer = new PluginInstaller({ dataDir, fetchFn });
  for (const step of planSync(ids, catalog, installed, autoUpdate)) {
    switch (step.action) {
      case 'missing':
        log('warn', `${step.id}: not found in the store. Check the id in PLUGINS.`);
        continue;
      case 'current':
        log('info', `${step.id}: up to date (${step.version})`);
        continue;
      case 'outdated':
        log('info', `${step.id}: ${step.version} installed, ${step.latest} available (auto update is off)`);
        continue;
    }
    try {
      const result = await installer.install(step.id, catalog);
      const versions = new Map(catalog.plugins.map((p) => [p.id, p.version]));
      for (const id of result.installed) {
        if (id === step.id && step.action === 'update') {
          log('info', `${id}: updated ${step.from} -> ${step.to}`);
        } else {
          log('info', `${id}: installed ${versions.get(id) ?? ''}`.trimEnd());
        }
        installed.set(id, versions.get(id) ?? null);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log('error', `${step.id}: install failed: ${message}`);
    }
  }
}
