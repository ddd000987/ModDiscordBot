import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { validateManifest } from '@moddiscordbot/core';
import { API_VERSION } from '@moddiscordbot/sdk';
import type {
  InstalledPlugin,
  StoreCatalog,
  StoreOperationProgress,
  StorePluginEntry,
} from '../../shared/types.ts';
import { removePluginFromConfig, setPluginEnabledInConfig } from '../config-editor.ts';
import { listInstalledPlugins } from '../plugins.ts';
import type { FetchLike } from './catalog.ts';
import { StoreError } from './errors.ts';
import { satisfiesRange } from './semver.ts';
import { extractZipSafe, type ZipLimits } from './zip.ts';

const DOWNLOAD_TIMEOUT_MS = 60_000;

/**
 * Resolve the ordered list of plugins to install/update for `targetId`,
 * including missing or outdated dependencies recursively (dependencies first).
 */
export function resolveInstallPlan(
  targetId: string,
  catalog: StoreCatalog,
  installed: ReadonlyMap<string, { version: string; invalidManifest?: boolean }>,
  currentApiVersion = API_VERSION,
): StorePluginEntry[] {
  const byId = new Map(catalog.plugins.map((p) => [p.id, p]));
  const plan: StorePluginEntry[] = [];
  const planned = new Set<string>();
  const visiting = new Set<string>();

  function visit(id: string, requiredRange?: string): void {
    const entry = byId.get(id);
    if (!entry) {
      if (requiredRange) {
        throw new StoreError('DEPENDENCY', `Missing dependency "${id}" (${requiredRange}) in store`);
      }
      throw new StoreError('NOT_FOUND', `Plugin "${id}" was not found in store`);
    }

    if (requiredRange && !satisfiesRange(entry.version, requiredRange)) {
      throw new StoreError(
        'DEPENDENCY',
        `Dependency "${id}" requires ${requiredRange}, but store has ${entry.version}`,
      );
    }

    if (entry.apiVersion !== currentApiVersion) {
      throw new StoreError(
        'API_INCOMPATIBLE',
        `Plugin "${id}" requires a newer version of ModDiscordBot (API v${entry.apiVersion})`,
      );
    }

    if (planned.has(id)) return;
    if (visiting.has(id)) {
      throw new StoreError('CYCLE', `Circular dependency detected involving "${id}"`);
    }

    visiting.add(id);

    const deps = entry.dependencies ?? {};
    for (const [depId, depRange] of Object.entries(deps)) {
      const localDep = installed.get(depId);
      const localSatisfies =
        localDep !== undefined &&
        !localDep.invalidManifest &&
        satisfiesRange(localDep.version, depRange);
      if (!localSatisfies) {
        visit(depId, depRange);
      }
    }

    visiting.delete(id);
    planned.add(id);
    plan.push(entry);
  }

  visit(targetId);
  return plan;
}

/**
 * Find other installed plugins that declare a dependency on `pluginId`.
 */
export function findDependents(
  pluginId: string,
  installed: ReadonlyArray<Pick<InstalledPlugin, 'id' | 'dependencies'>>,
): string[] {
  const dependents: string[] = [];
  for (const plugin of installed) {
    if (plugin.id === pluginId) continue;
    if (plugin.dependencies && pluginId in plugin.dependencies) {
      dependents.push(plugin.id);
    }
  }
  dependents.sort();
  return dependents;
}

async function downloadWithProgress(
  fetchFn: FetchLike,
  url: string,
  expectedSize: number,
  onChunk: (received: number, total: number) => void,
): Promise<Uint8Array> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);

  try {
    const response = await fetchFn(url, { signal: controller.signal });
    if (!response.ok) {
      throw new StoreError('NETWORK', `Download failed: HTTP ${response.status}`);
    }

    const headerLen = Number(response.headers.get('content-length') ?? '0');
    const totalBytes = Number.isFinite(headerLen) && headerLen > 0 ? headerLen : expectedSize;

    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          onChunk(received, totalBytes);
        }
      }

      const combined = new Uint8Array(received);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return combined;
    }

    const buffer = new Uint8Array(await response.arrayBuffer());
    onChunk(buffer.byteLength, totalBytes);
    return buffer;
  } catch (err) {
    if (err instanceof StoreError) throw err;
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'Download timed out'
        : err instanceof Error
          ? err.message
          : String(err);
    throw new StoreError('NETWORK', message, { cause: err });
  } finally {
    clearTimeout(timer);
  }
}

export interface PluginInstallerOptions {
  dataDir: string;
  fetchFn: FetchLike;
  apiVersion?: number;
  zipLimits?: ZipLimits;
  onChanged?: (change: { type: 'install' | 'remove'; pluginIds: string[] }) => void;
}

export class PluginInstaller {
  private readonly dataDir: string;
  private readonly fetchFn: FetchLike;
  private readonly apiVersion: number;
  private readonly zipLimits?: ZipLimits;
  private readonly onChanged?: (change: { type: 'install' | 'remove'; pluginIds: string[] }) => void;
  private queue: Promise<void> = Promise.resolve();

  constructor(options: PluginInstallerOptions) {
    this.dataDir = options.dataDir;
    this.fetchFn = options.fetchFn;
    this.apiVersion = options.apiVersion ?? API_VERSION;
    this.zipLimits = options.zipLimits;
    this.onChanged = options.onChanged;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  install(
    targetId: string,
    catalog: StoreCatalog,
    onProgress?: (progress: StoreOperationProgress) => void,
  ): Promise<{ installed: string[] }> {
    return this.enqueue(async () => {
      const currentInstalled = listInstalledPlugins(this.dataDir, []);
      const installedMap = new Map(
        currentInstalled.map((p) => [p.id, { version: p.version, invalidManifest: p.invalidManifest }]),
      );

      const plan = resolveInstallPlan(targetId, catalog, installedMap, this.apiVersion);
      const pluginsRoot = path.join(this.dataDir, 'plugins');
      const stagingRoot = path.join(pluginsRoot, '.staging');
      const installedIds: string[] = [];

      for (let i = 0; i < plan.length; i += 1) {
        const entry = plan[i];
        const emit = (
          phase: StoreOperationProgress['phase'],
          receivedBytes: number,
          totalBytes: number,
        ) => {
          onProgress?.({
            targetId,
            pluginId: entry.id,
            phase,
            receivedBytes,
            totalBytes,
            stepIndex: i,
            totalSteps: plan.length,
          });
        };

        emit('downloading', 0, entry.size);
        const bytes = await downloadWithProgress(this.fetchFn, entry.url, entry.size, (r, t) => {
          emit('downloading', r, t);
        });

        emit('verifying', bytes.byteLength, entry.size);
        if (bytes.byteLength !== entry.size) {
          throw new StoreError(
            'CHECKSUM',
            `Size mismatch for "${entry.id}": expected ${entry.size} bytes, got ${bytes.byteLength}`,
          );
        }

        const actualHash = crypto.createHash('sha256').update(bytes).digest('hex');
        if (actualHash !== entry.sha256.toLowerCase()) {
          throw new StoreError(
            'CHECKSUM',
            `Checksum mismatch for "${entry.id}"`,
          );
        }

        const stagingDir = path.join(stagingRoot, entry.id);
        const backupDir = path.join(stagingRoot, `${entry.id}.old`);
        const targetDir = path.join(pluginsRoot, entry.id);

        try {
          fs.rmSync(stagingDir, { recursive: true, force: true });
          fs.mkdirSync(stagingDir, { recursive: true });
        } catch (err) {
          throw new StoreError(
            'DISK',
            `Failed to prepare staging directory: ${err instanceof Error ? err.message : String(err)}`,
            { cause: err },
          );
        }

        emit('extracting', bytes.byteLength, entry.size);
        try {
          extractZipSafe(bytes, stagingDir, this.zipLimits);
        } catch (err) {
          fs.rmSync(stagingDir, { recursive: true, force: true });
          throw err;
        }

        // Validate staged plugin.json against manifest schema and catalog entry
        try {
          const manifestPath = path.join(stagingDir, 'plugin.json');
          const rawText = fs.readFileSync(manifestPath, 'utf8');
          const parsed: unknown = JSON.parse(rawText);
          const manifest = validateManifest(parsed, entry.id);
          if (manifest.id !== entry.id || manifest.version !== entry.version) {
            throw new Error(
              `Manifest mismatch: expected ${entry.id}@${entry.version}, got ${manifest.id}@${manifest.version}`,
            );
          }
        } catch (err) {
          fs.rmSync(stagingDir, { recursive: true, force: true });
          throw new StoreError(
            'INVALID_PACKAGE',
            `Invalid plugin package for "${entry.id}": ${err instanceof Error ? err.message : String(err)}`,
            { cause: err },
          );
        }

        emit('installing', bytes.byteLength, entry.size);
        let movedOldToBackup = false;
        try {
          fs.rmSync(backupDir, { recursive: true, force: true });
          if (fs.existsSync(targetDir)) {
            fs.renameSync(targetDir, backupDir);
            movedOldToBackup = true;
          }
          fs.renameSync(stagingDir, targetDir);
        } catch (err) {
          // Roll back if replacement failed
          if (movedOldToBackup && !fs.existsSync(targetDir) && fs.existsSync(backupDir)) {
            try {
              fs.renameSync(backupDir, targetDir);
            } catch {
              // Best-effort rollback
            }
          }
          fs.rmSync(stagingDir, { recursive: true, force: true });
          throw new StoreError(
            'DISK',
            `Failed to install "${entry.id}": ${err instanceof Error ? err.message : String(err)}`,
            { cause: err },
          );
        }

        if (movedOldToBackup) {
          fs.rmSync(backupDir, { recursive: true, force: true });
        }

        try {
          setPluginEnabledInConfig(this.dataDir, entry.id, true);
        } catch (err) {
          throw new StoreError(
            'DISK',
            `Failed to update config.yml: ${err instanceof Error ? err.message : String(err)}`,
            { cause: err },
          );
        }

        installedIds.push(entry.id);
      }

      this.cleanupEmptyStaging(stagingRoot);
      this.onChanged?.({ type: 'install', pluginIds: installedIds });
      return { installed: installedIds };
    });
  }

  remove(pluginId: string): Promise<void> {
    return this.enqueue(async () => {
      const currentInstalled = listInstalledPlugins(this.dataDir, []);
      const dependents = findDependents(pluginId, currentInstalled);
      if (dependents.length > 0) {
        throw new StoreError(
          'IN_USE',
          `Cannot remove "${pluginId}" because it is required by: ${dependents.join(', ')}`,
          { dependents },
        );
      }

      const targetDir = path.join(this.dataDir, 'plugins', pluginId);
      try {
        fs.rmSync(targetDir, { recursive: true, force: true });
        removePluginFromConfig(this.dataDir, pluginId);
      } catch (err) {
        throw new StoreError(
          'DISK',
          `Failed to remove "${pluginId}": ${err instanceof Error ? err.message : String(err)}`,
          { cause: err },
        );
      }

      // Note: `<data>/plugin-data/<pluginId>` is intentionally preserved.
      this.onChanged?.({ type: 'remove', pluginIds: [pluginId] });
    });
  }

  private cleanupEmptyStaging(stagingRoot: string): void {
    try {
      if (fs.existsSync(stagingRoot) && fs.readdirSync(stagingRoot).length === 0) {
        fs.rmdirSync(stagingRoot);
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}
