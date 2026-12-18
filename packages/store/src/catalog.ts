import fs from 'node:fs';
import path from 'node:path';
import { API_VERSION, type LocalizedText } from '@moddiscordbot/sdk';
import type { InstalledPlugin, StoreCatalog, StorePluginEntry } from '../../shared/types.ts';
import { isNewerVersion, isValidSemver } from './semver.ts';

export const STORE_CACHE_FILE = 'store-cache.json';
export const CATALOG_FETCH_TIMEOUT_MS = 15_000;

const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const SHA256_RE = /^[a-fA-F0-9]{64}$/;

export type FetchLike = (
  input: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string> },
) => Promise<Response>;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateLocalizedText(value: unknown, field: string): LocalizedText | null {
  if (!isPlainObject(value)) return null;
  if (typeof value.en !== 'string' || value.en.trim().length === 0) return null;
  const result: Record<string, string> = {};
  for (const [lang, text] of Object.entries(value)) {
    if (typeof text !== 'string') {
      return null;
    }
    result[lang] = text;
  }
  void field;
  return result as LocalizedText;
}

function validateStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    return null;
  }
  return [...value];
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function validatePluginEntry(raw: unknown): { entry: StorePluginEntry | null; reason?: string } {
  if (!isPlainObject(raw)) {
    return { entry: null, reason: 'entry is not an object' };
  }
  if (typeof raw.id !== 'string' || !ID_RE.test(raw.id)) {
    return { entry: null, reason: `invalid id "${String(raw.id)}"` };
  }
  if (typeof raw.version !== 'string' || !isValidSemver(raw.version)) {
    return { entry: null, reason: `invalid version "${String(raw.version)}"` };
  }
  if (typeof raw.apiVersion !== 'number' || !Number.isInteger(raw.apiVersion) || raw.apiVersion < 1) {
    return { entry: null, reason: `invalid apiVersion "${String(raw.apiVersion)}"` };
  }
  const name = validateLocalizedText(raw.name, 'name');
  if (!name) {
    return { entry: null, reason: 'invalid name' };
  }
  const description = validateLocalizedText(raw.description, 'description');
  if (!description) {
    return { entry: null, reason: 'invalid description' };
  }
  if (typeof raw.size !== 'number' || !Number.isInteger(raw.size) || raw.size <= 0) {
    return { entry: null, reason: `invalid size "${String(raw.size)}"` };
  }
  if (typeof raw.sha256 !== 'string' || !SHA256_RE.test(raw.sha256)) {
    return { entry: null, reason: 'invalid sha256' };
  }
  if (!isHttpUrl(raw.url)) {
    return { entry: null, reason: 'invalid url' };
  }

  const entry: StorePluginEntry = {
    id: raw.id,
    version: raw.version,
    apiVersion: raw.apiVersion,
    name,
    description,
    size: raw.size,
    sha256: raw.sha256.toLowerCase(),
    url: raw.url,
  };

  if (raw.author !== undefined) {
    if (typeof raw.author !== 'string') {
      return { entry: null, reason: 'invalid author' };
    }
    entry.author = raw.author;
  }

  if (raw.intents !== undefined) {
    const intents = validateStringArray(raw.intents);
    if (!intents) return { entry: null, reason: 'invalid intents' };
    entry.intents = intents;
  }

  if (raw.permissions !== undefined) {
    const permissions = validateStringArray(raw.permissions);
    if (!permissions) return { entry: null, reason: 'invalid permissions' };
    entry.permissions = permissions;
  }

  if (raw.dependencies !== undefined) {
    if (!isPlainObject(raw.dependencies)) {
      return { entry: null, reason: 'invalid dependencies' };
    }
    const deps: Record<string, string> = {};
    for (const [depId, range] of Object.entries(raw.dependencies)) {
      if (!ID_RE.test(depId) || typeof range !== 'string' || range.trim().length === 0) {
        return { entry: null, reason: `invalid dependency "${depId}"` };
      }
      deps[depId] = range.trim();
    }
    entry.dependencies = deps;
  }

  return { entry };
}

/**
 * Validate a parsed store index JSON object.
 * Invalid individual plugin entries are skipped and reported via `onWarning`.
 * Throws if the top-level catalog structure is invalid.
 */
export function validateCatalog(raw: unknown, onWarning?: (message: string) => void): StoreCatalog {
  if (!isPlainObject(raw)) {
    throw new Error('Store index must be a JSON object');
  }
  if (raw.schemaVersion !== 1) {
    throw new Error(`Unsupported store schemaVersion: ${String(raw.schemaVersion)}`);
  }
  if (typeof raw.generatedAt !== 'string' || raw.generatedAt.trim().length === 0) {
    throw new Error('Store index missing "generatedAt"');
  }
  if (!Array.isArray(raw.plugins)) {
    throw new Error('Store index "plugins" must be an array');
  }

  const seenIds = new Set<string>();
  const plugins: StorePluginEntry[] = [];

  for (let i = 0; i < raw.plugins.length; i += 1) {
    const item = raw.plugins[i];
    const { entry, reason } = validatePluginEntry(item);
    if (!entry) {
      onWarning?.(`Skipping invalid store entry at index ${i}: ${reason ?? 'unknown error'}`);
      continue;
    }
    if (seenIds.has(entry.id)) {
      onWarning?.(`Skipping duplicate store entry "${entry.id}"`);
      continue;
    }
    seenIds.add(entry.id);
    plugins.push(entry);
  }

  return {
    schemaVersion: 1,
    generatedAt: raw.generatedAt,
    plugins,
  };
}

export function loadCachedCatalog(dataDir: string, onWarning?: (message: string) => void): StoreCatalog | null {
  const filePath = path.join(dataDir, STORE_CACHE_FILE);
  try {
    const rawText = fs.readFileSync(filePath, 'utf8');
    const parsed: unknown = JSON.parse(rawText);
    return validateCatalog(parsed, onWarning);
  } catch {
    return null;
  }
}

export function saveCachedCatalog(dataDir: string, catalog: StoreCatalog): void {
  fs.mkdirSync(dataDir, { recursive: true });
  const filePath = path.join(dataDir, STORE_CACHE_FILE);
  fs.writeFileSync(filePath, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
}

/**
 * Return a map of `pluginId -> availableVersion` for installed plugins that have
 * a newer compatible version in the catalog.
 */
export function findAvailableUpdates(
  catalog: StoreCatalog | null,
  installed: ReadonlyArray<Pick<InstalledPlugin, 'id' | 'version' | 'invalidManifest'>>,
  currentApiVersion = API_VERSION,
): Record<string, string> {
  if (!catalog) return {};
  const installedById = new Map(installed.map((p) => [p.id, p]));
  const updates: Record<string, string> = {};

  for (const entry of catalog.plugins) {
    if (entry.apiVersion !== currentApiVersion) continue;
    const local = installedById.get(entry.id);
    if (!local || local.invalidManifest || !local.version) continue;
    if (isNewerVersion(entry.version, local.version)) {
      updates[entry.id] = entry.version;
    }
  }

  return updates;
}

export interface StoreCatalogClientOptions {
  dataDir: string;
  fetchFn: FetchLike;
  timeoutMs?: number;
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void;
}

export class StoreCatalogClient {
  private readonly dataDir: string;
  private readonly fetchFn: FetchLike;
  private readonly timeoutMs: number;
  private readonly onLog?: (level: 'info' | 'warn' | 'error', message: string) => void;
  private memoryCache: StoreCatalog | null = null;

  constructor(options: StoreCatalogClientOptions) {
    this.dataDir = options.dataDir;
    this.fetchFn = options.fetchFn;
    this.timeoutMs = options.timeoutMs ?? CATALOG_FETCH_TIMEOUT_MS;
    this.onLog = options.onLog;
    this.memoryCache = loadCachedCatalog(this.dataDir, (msg) => this.onLog?.('warn', msg));
  }

  getCached(): StoreCatalog | null {
    if (!this.memoryCache) {
      this.memoryCache = loadCachedCatalog(this.dataDir, (msg) => this.onLog?.('warn', msg));
    }
    return this.memoryCache;
  }

  async fetch(url: string): Promise<{ catalog: StoreCatalog | null; fromCache: boolean; error?: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
      }
      const raw: unknown = await response.json();
      const catalog = validateCatalog(raw, (msg) => this.onLog?.('warn', msg));
      this.memoryCache = catalog;
      try {
        saveCachedCatalog(this.dataDir, catalog);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.onLog?.('warn', `Failed to write store cache: ${msg}`);
      }
      return { catalog, fromCache: false };
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? 'Request timed out'
          : err instanceof Error
            ? err.message
            : String(err);
      this.onLog?.('warn', `Failed to fetch store catalog from ${url}: ${message}`);
      const cached = this.getCached();
      return {
        catalog: cached,
        fromCache: cached !== null,
        error: message,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
