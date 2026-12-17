import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type {
  AppSettings,
  AppUpdateStatus,
  DesktopApi,
  DesktopBotState,
  InstalledPlugin,
  LogEntry,
  StoreOperationProgress,
  TokenStatus,
} from '../shared/types.ts';

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T) => {
    listener(payload);
  };
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

const api: DesktopApi = {
  getInitialData: () => ipcRenderer.invoke('app:getInitialData'),
  saveTokenAndConnect: (token: string) => ipcRenderer.invoke('bot:saveTokenAndConnect', token),
  connect: () => ipcRenderer.invoke('bot:connect'),
  disconnect: () => ipcRenderer.invoke('bot:disconnect'),
  retryBot: () => ipcRenderer.invoke('bot:retry'),
  openInviteUrl: () => ipcRenderer.invoke('bot:openInviteUrl'),
  openExternal: (url: string) => ipcRenderer.invoke('app:openExternal', url),
  openLogsFolder: () => ipcRenderer.invoke('app:openLogsFolder'),
  setPluginEnabled: (pluginId: string, enabled: boolean) =>
    ipcRenderer.invoke('plugins:setEnabled', pluginId, enabled),
  setPluginConfig: (pluginId: string, values: Record<string, unknown>) =>
    ipcRenderer.invoke('plugins:setConfig', pluginId, values),
  updateSettings: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:update', patch),
  restartApp: (options?: { normalMode?: boolean }) => ipcRenderer.invoke('app:restart', options),

  fetchStoreCatalog: (forceRefresh?: boolean) =>
    ipcRenderer.invoke('store:fetchCatalog', forceRefresh),
  installStorePlugin: (pluginId: string) => ipcRenderer.invoke('store:install', pluginId),
  removeStorePlugin: (pluginId: string) => ipcRenderer.invoke('store:remove', pluginId),

  checkForAppUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadAndInstallAppUpdate: () => ipcRenderer.invoke('updater:downloadAndInstall'),

  onStateChange: (listener: (state: DesktopBotState) => void) => subscribe('bot:state', listener),
  onTokenChange: (listener: (token: TokenStatus) => void) => subscribe('bot:token', listener),
  onPluginsChange: (listener: (plugins: InstalledPlugin[]) => void) =>
    subscribe('bot:plugins', listener),
  onLog: (listener: (entry: LogEntry) => void) => subscribe('bot:log', listener),
  onSettingsChange: (
    listener: (payload: { settings: AppSettings; resolvedLanguage: string }) => void,
  ) => subscribe('settings:change', listener),
  onNeedsRestartChange: (listener: (needsRestart: boolean) => void) =>
    subscribe('app:needsRestart', listener),
  onConfigErrorChange: (listener: (error: string | null) => void) =>
    subscribe('app:configError', listener),
  onNeedsReinviteChange: (listener: (needsReinvite: boolean) => void) =>
    subscribe('bot:needsReinvite', listener),
  onStoreProgress: (listener: (progress: StoreOperationProgress | null) => void) =>
    subscribe('store:progress', listener),
  onPluginUpdatesChange: (listener: (count: number) => void) =>
    subscribe('store:updates', listener),
  onAppUpdateChange: (listener: (status: AppUpdateStatus) => void) =>
    subscribe('updater:status', listener),
};

contextBridge.exposeInMainWorld('api', api);
