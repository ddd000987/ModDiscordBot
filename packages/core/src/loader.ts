import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Context, Fiber, PluginDefinition, PluginManifest } from '@moddiscordbot/sdk';
import { getPluginConfig, type AppConfig } from './config.ts';
import type { AppLogger } from './logger.ts';
import { validateManifest } from './manifest.ts';
import { applyConfigDefaults } from './plugin-config.ts';
import type { PluginInfo, PluginState } from './protocol.ts';

// Cordis FiberState numeric values (avoid referencing const enum at runtime under Node type stripping)
const FIBER_PENDING = 0;
const FIBER_ACTIVE = 2;
const FIBER_FAILED = 3;

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function parseSemver(version: string): [number, number, number] | null {
  const match = SEMVER_RE.exec(version);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareSemver(a: [number, number, number], b: [number, number, number]): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

/** Support `*`, exact `x.y.z`, and caret `^x.y.z` version ranges. */
export function satisfiesVersion(version: string, range: string): boolean {
  const trimmed = range.trim();
  if (trimmed === '*') {
    return parseSemver(version) !== null;
  }
  if (trimmed.startsWith('^')) {
    const v = parseSemver(version);
    const base = parseSemver(trimmed.slice(1));
    if (!v || !base) return false;
    if (compareSemver(v, base) < 0) return false;
    if (base[0] > 0) return v[0] === base[0];
    if (base[1] > 0) return v[0] === 0 && v[1] === base[1];
    return v[0] === 0 && v[1] === 0 && v[2] === base[2];
  }
  const v = parseSemver(version);
  const exact = parseSemver(trimmed);
  if (!v || !exact) return false;
  return compareSemver(v, exact) === 0;
}

function isPluginDefinition(value: unknown): value is PluginDefinition {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.name === 'string' &&
    candidate.name.length > 0 &&
    typeof candidate.apply === 'function'
  );
}

function formatError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

function mapFiberState(state: number): PluginState {
  if (state === FIBER_ACTIVE) return 'active';
  if (state === FIBER_PENDING) return 'pending';
  return 'failed';
}

interface ScannedPlugin {
  dir: string;
  manifest: PluginManifest;
  config: Record<string, unknown>;
}

export class PluginLoader {
  private readonly ctx: Context;
  private readonly pluginsDir: string;
  private readonly appConfig: AppConfig;
  private readonly logger?: AppLogger;
  private readonly safeModeOverride?: boolean;

  private readonly records = new Map<string, PluginInfo>();
  private readonly fibers = new Map<string, Fiber>();
  private loadOrder: ScannedPlugin[] = [];

  constructor(
    ctx: Context,
    pluginsDir: string,
    appConfig: AppConfig,
    logger?: AppLogger,
    options?: { safeMode?: boolean },
  ) {
    this.ctx = ctx;
    this.pluginsDir = path.resolve(pluginsDir);
    this.appConfig = appConfig;
    this.logger = logger;
    this.safeModeOverride = options?.safeMode;
  }

  private isSafeMode(): boolean {
    return this.safeModeOverride ?? process.env.MODDISCORDBOT_SAFE_MODE === '1';
  }

  /**
   * Scan `pluginsDir`, validate manifests, filter disabled plugins, and
   * resolve dependencies in topological order.
   */
  scan(): PluginInfo[] {
    this.records.clear();
    this.loadOrder = [];

    if (!fs.existsSync(this.pluginsDir)) {
      return [];
    }

    const safeMode = this.isSafeMode();
    const candidates = new Map<string, ScannedPlugin>();
    const entries = fs.readdirSync(this.pluginsDir).sort();

    for (const entry of entries) {
      if (entry.startsWith('.')) {
        continue;
      }
      const pluginDir = path.join(this.pluginsDir, entry);
      let stat: fs.Stats;
      try {
        stat = fs.statSync(pluginDir);
      } catch {
        continue;
      }
      if (!stat.isDirectory()) {
        continue;
      }

      const manifestPath = path.join(pluginDir, 'plugin.json');
      if (!fs.existsSync(manifestPath)) {
        continue;
      }

      if (safeMode) {
        let id = entry;
        let version = '0.0.0';
        try {
          const rawText = fs.readFileSync(manifestPath, 'utf8');
          const rawJson: unknown = JSON.parse(rawText);
          const manifest = validateManifest(rawJson, entry);
          id = manifest.id;
          version = manifest.version;
        } catch {
          // Keep fallback id/version in safe mode
        }
        this.records.set(id, {
          id,
          version,
          state: 'disabled',
          error: 'safe mode',
        });
        continue;
      }

      let manifest: PluginManifest;
      try {
        const rawText = fs.readFileSync(manifestPath, 'utf8');
        const rawJson: unknown = JSON.parse(rawText);
        manifest = validateManifest(rawJson, entry);
      } catch (err) {
        const message = formatError(err);
        this.records.set(entry, {
          id: entry,
          version: '0.0.0',
          state: 'failed',
          error: message,
        });
        this.logger?.warn('loader', `Invalid plugin "${entry}": ${message}`);
        continue;
      }

      const { enabled, config } = getPluginConfig(this.appConfig, manifest.id);
      if (!enabled) {
        this.records.set(manifest.id, {
          id: manifest.id,
          version: manifest.version,
          state: 'disabled',
        });
        continue;
      }

      const resolvedConfig = applyConfigDefaults(manifest.configSchema, config);
      candidates.set(manifest.id, { dir: pluginDir, manifest, config: resolvedConfig });
    }

    // Resolve missing or incompatible dependencies iteratively until fixed point
    let changed = true;
    while (changed) {
      changed = false;
      for (const [id, plugin] of candidates) {
        const deps = plugin.manifest.dependencies;
        if (!deps) continue;

        for (const [depId, range] of Object.entries(deps)) {
          const dep = candidates.get(depId);
          if (!dep) {
            const error = `missing dependency: ${depId}`;
            this.records.set(id, {
              id,
              version: plugin.manifest.version,
              state: 'failed',
              error,
            });
            this.logger?.warn('loader', `Plugin "${id}" cannot load: ${error}`);
            candidates.delete(id);
            changed = true;
            break;
          }
          if (!satisfiesVersion(dep.manifest.version, range)) {
            const error = `incompatible dependency: ${depId} (requires ${range}, found ${dep.manifest.version})`;
            this.records.set(id, {
              id,
              version: plugin.manifest.version,
              state: 'failed',
              error,
            });
            this.logger?.warn('loader', `Plugin "${id}" cannot load: ${error}`);
            candidates.delete(id);
            changed = true;
            break;
          }
        }
      }
    }

    // Topological sort (Kahn's algorithm); remaining nodes have cycles
    const inDegree = new Map<string, number>();
    const dependents = new Map<string, string[]>();

    for (const id of candidates.keys()) {
      inDegree.set(id, 0);
      dependents.set(id, []);
    }

    for (const [id, plugin] of candidates) {
      const deps = plugin.manifest.dependencies;
      if (!deps) continue;
      for (const depId of Object.keys(deps)) {
        inDegree.set(id, (inDegree.get(id) ?? 0) + 1);
        dependents.get(depId)?.push(id);
      }
    }

    const queue: string[] = [];
    for (const [id, deg] of inDegree) {
      if (deg === 0) queue.push(id);
    }
    queue.sort();

    const ordered: ScannedPlugin[] = [];
    while (queue.length > 0) {
      const id = queue.shift()!;
      const plugin = candidates.get(id)!;
      ordered.push(plugin);
      this.records.set(id, {
        id,
        version: plugin.manifest.version,
        state: 'pending',
      });

      const nextList = dependents.get(id) ?? [];
      for (const nextId of nextList) {
        const nextDeg = (inDegree.get(nextId) ?? 0) - 1;
        inDegree.set(nextId, nextDeg);
        if (nextDeg === 0) {
          queue.push(nextId);
          queue.sort();
        }
      }
    }

    // Any candidate not placed in `ordered` is part of or blocked by a cycle
    for (const [id, plugin] of candidates) {
      if (this.records.has(id)) continue;
      const error = 'circular dependency';
      this.records.set(id, {
        id,
        version: plugin.manifest.version,
        state: 'failed',
        error,
      });
      this.logger?.warn('loader', `Plugin "${id}" cannot load: ${error}`);
    }

    this.loadOrder = ordered;
    return this.list();
  }

  /** Union of GatewayIntentBits names across manifests of plugins that will be loaded. */
  intents(): string[] {
    const result = new Set<string>();
    for (const plugin of this.loadOrder) {
      for (const intent of plugin.manifest.intents ?? []) {
        result.add(intent);
      }
    }
    return [...result];
  }

  /** Union of PermissionFlagsBits names across manifests of plugins that will be loaded. */
  permissions(): string[] {
    const result = new Set<string>();
    for (const plugin of this.loadOrder) {
      for (const perm of plugin.manifest.permissions ?? []) {
        result.add(perm);
      }
    }
    return [...result];
  }

  /** Import and activate every scanned plugin in topological order. */
  async loadAll(): Promise<PluginInfo[]> {
    for (const plugin of this.loadOrder) {
      const { id, version, main = 'index.js', dependencies } = plugin.manifest;

      if (dependencies) {
        let failedDep: string | null = null;
        for (const depId of Object.keys(dependencies)) {
          if (this.records.get(depId)?.state !== 'active') {
            failedDep = depId;
            break;
          }
        }
        if (failedDep !== null) {
          const error = `dependency failed: ${failedDep}`;
          this.records.set(id, { id, version, state: 'failed', error });
          this.logger?.warn('loader', `Plugin "${id}" cannot load: ${error}`);
          continue;
        }
      }

      const entryPath = path.join(plugin.dir, main);

      let mod: Record<string, unknown>;
      try {
        mod = (await import(pathToFileURL(entryPath).href)) as Record<string, unknown>;
      } catch (err) {
        const message = formatError(err);
        this.records.set(id, { id, version, state: 'failed', error: message });
        this.logger?.error('loader', `Failed to import plugin "${id}": ${message}`);
        continue;
      }

      const def = mod.default;
      if (!isPluginDefinition(def)) {
        const message = 'Invalid plugin export: expected default export with "name" and "apply"';
        this.records.set(id, { id, version, state: 'failed', error: message });
        this.logger?.error('loader', `Failed to load plugin "${id}": ${message}`);
        continue;
      }

      const fiber = this.ctx.use(def, plugin.config);
      this.fibers.set(id, fiber);

      try {
        await fiber;
        const state = mapFiberState(fiber.state);
        const info: PluginInfo = { id, version, state };
        if (state === 'failed') {
          info.error = 'Plugin failed to activate';
        }
        this.records.set(id, info);
      } catch (err) {
        const message = formatError(err);
        this.records.set(id, { id, version, state: 'failed', error: message });
        this.logger?.error('loader', `Plugin "${id}" failed to activate: ${message}`);
      }
    }

    return this.list();
  }

  /** Return the current PluginInfo list. */
  list(): PluginInfo[] {
    const result: PluginInfo[] = [];
    for (const [id, record] of this.records) {
      const fiber = this.fibers.get(id);
      if (fiber) {
        const liveState = mapFiberState(fiber.state);
        if (liveState !== record.state) {
          const updated: PluginInfo = {
            id: record.id,
            version: record.version,
            state: liveState,
          };
          if (liveState === 'failed' && record.error) {
            updated.error = record.error;
          }
          this.records.set(id, updated);
          result.push({ ...updated });
          continue;
        }
      }
      result.push({ ...record });
    }
    return result;
  }

  /** Unload all loaded plugins in reverse order. */
  async unloadAll(): Promise<void> {
    const entries = [...this.fibers.entries()].reverse();
    this.fibers.clear();
    for (const [id, fiber] of entries) {
      try {
        await fiber.dispose();
      } catch (err) {
        this.logger?.error('loader', `Error unloading plugin "${id}": ${formatError(err)}`);
      }
    }
  }
}
