import type { PluginState } from '@moddiscordbot/core/protocol';
import type { BotErrorCode, BotStatus, ConfigField, LocalizedText } from '@moddiscordbot/sdk';

export type DesktopBotErrorCode = BotErrorCode | 'BOT_CRASHED';

export interface DesktopBotState {
  status: BotStatus;
  user?: { id: string; tag: string; avatarUrl: string | null };
  error?: { code: DesktopBotErrorCode; message: string };
}

export type LanguageSetting = 'system' | string;

export interface AppSettings {
  language: LanguageSetting;
  launchAtLogin: boolean;
  autoConnect: boolean;
  checkUpdates: boolean;
  storeUrl: string;
  storeTrustNoticeDismissed: boolean;
}

export interface TokenStatus {
  hasToken: boolean;
  /** Last 4 characters of the saved token, or null if no token is saved. */
  hint: string | null;
}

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

export type PluginConfigResult =
  | { ok: true; plugins: InstalledPlugin[]; needsRestart: boolean }
  | { ok: false; errors: Record<string, string> };

export interface LogEntry {
  timestamp: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  scope: string;
  message: string;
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

export type AppUpdateStatus =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'up-to-date' }
  | { state: 'available'; version: string }
  | { state: 'downloading'; version: string; percent: number }
  | { state: 'downloaded'; version: string }
  | { state: 'unsupported' }
  | { state: 'error'; message: string };

export interface InitialAppData {
  state: DesktopBotState;
  token: TokenStatus;
  settings: AppSettings;
  resolvedLanguage: string;
  availableLanguages: string[];
  plugins: InstalledPlugin[];
  logs: LogEntry[];
  appVersion: string;
  apiVersion: number;
  needsRestart: boolean;
  safeMode: boolean;
  configError: string | null;
  needsReinvite: boolean;
  pluginUpdatesCount: number;
  appUpdate: AppUpdateStatus;
}

export interface DesktopApi {
  getInitialData(): Promise<InitialAppData>;
  saveTokenAndConnect(token: string): Promise<TokenStatus>;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  retryBot(): Promise<void>;
  openInviteUrl(): Promise<boolean>;
  openExternal(url: string): Promise<void>;
  openLogsFolder(): Promise<void>;
  setPluginEnabled(pluginId: string, enabled: boolean): Promise<{
    plugins: InstalledPlugin[];
    needsRestart: boolean;
  }>;
  setPluginConfig(pluginId: string, values: Record<string, unknown>): Promise<PluginConfigResult>;
  updateSettings(patch: Partial<AppSettings>): Promise<{
    settings: AppSettings;
    resolvedLanguage: string;
  }>;
  restartApp(options?: { normalMode?: boolean }): Promise<void>;

  fetchStoreCatalog(forceRefresh?: boolean): Promise<StoreFetchResult>;
  installStorePlugin(pluginId: string): Promise<StoreActionResult>;
  removeStorePlugin(pluginId: string): Promise<StoreActionResult>;

  checkForAppUpdates(): Promise<AppUpdateStatus>;
  downloadAndInstallAppUpdate(): Promise<AppUpdateStatus>;

  onStateChange(listener: (state: DesktopBotState) => void): () => void;
  onTokenChange(listener: (token: TokenStatus) => void): () => void;
  onPluginsChange(listener: (plugins: InstalledPlugin[]) => void): () => void;
  onLog(listener: (entry: LogEntry) => void): () => void;
  onSettingsChange(
    listener: (payload: { settings: AppSettings; resolvedLanguage: string }) => void,
  ): () => void;
  onNeedsRestartChange(listener: (needsRestart: boolean) => void): () => void;
  onConfigErrorChange(listener: (error: string | null) => void): () => void;
  onNeedsReinviteChange(listener: (needsReinvite: boolean) => void): () => void;
  onStoreProgress(listener: (progress: StoreOperationProgress | null) => void): () => void;
  onPluginUpdatesChange(listener: (count: number) => void): () => void;
  onAppUpdateChange(listener: (status: AppUpdateStatus) => void): () => void;
}
