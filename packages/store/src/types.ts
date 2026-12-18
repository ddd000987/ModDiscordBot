import type { PluginState } from '@moddiscordbot/core/protocol';
import type { ConfigField, LocalizedText } from '@moddiscordbot/sdk';

export interface InstalledPlugin {
  id: string;
  version: string;
  name: LocalizedText;
  description: LocalizedText;
  author?: string;
  intents?: string[];
  permissions?: string[];
  dependencies?: Record<string, string>;
  enabled: boolean;
  state: PluginState;
  error?: string;
  invalidManifest?: boolean;
  configSchema?: ConfigField[];
  settingsNote?: LocalizedText;
  config: Record<string, unknown>;
}

export interface StorePluginEntry {
  id: string;
  version: string;
  apiVersion: number;
  name: LocalizedText;
  description: LocalizedText;
  author?: string;
  intents?: string[];
  permissions?: string[];
  dependencies?: Record<string, string>;
  size: number;
  sha256: string;
  url: string;
}

export interface StoreCatalog {
  schemaVersion: 1;
  generatedAt: string;
  plugins: StorePluginEntry[];
}

export type StoreErrorCode =
  | 'NETWORK'
  | 'CHECKSUM'
  | 'INVALID_PACKAGE'
  | 'DISK'
  | 'API_INCOMPATIBLE'
  | 'DEPENDENCY'
  | 'CYCLE'
  | 'NOT_FOUND'
  | 'IN_USE';

export interface StoreFetchResult {
  catalog: StoreCatalog | null;
  fromCache: boolean;
  error?: string;
  updatesAvailable: Record<string, string>;
}

export interface StoreOperationProgress {
  targetId: string;
  pluginId: string;
  phase: 'downloading' | 'verifying' | 'extracting' | 'installing' | 'removing';
  receivedBytes: number;
  totalBytes: number;
  stepIndex: number;
  totalSteps: number;
}

export interface StoreActionResult {
  ok: boolean;
  installed?: string[];
  plugins?: InstalledPlugin[];
  needsRestart?: boolean;
  errorCode?: StoreErrorCode;
  errorMessage?: string;
  dependents?: string[];
}
