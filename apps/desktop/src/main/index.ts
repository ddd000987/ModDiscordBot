import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  net,
  Notification,
  safeStorage,
  shell,
} from 'electron';
import { validateConfigValues } from '@moddiscordbot/core';
import { API_VERSION } from '@moddiscordbot/sdk';
import { pickLocalizedText, resolveAppLanguage } from '../shared/i18n.ts';
import type {
  AppSettings,
  InitialAppData,
  PluginConfigResult,
  StoreActionResult,
  StoreFetchResult,
} from '../shared/types.ts';
import { BotProcessManager } from './bot-process.ts';
import { setPluginConfigInConfig, setPluginEnabledInConfig } from './config-editor.ts';
import {
  evaluateCrashGuard,
  loadStartupState,
  markHealthyRun,
  recordRecentPlugins,
  removeRecentPlugin,
  saveStartupState,
} from './crash-guard.ts';
import { getAvailableLanguages, translate } from './i18n.ts';
import {
  collectEnabledPermissions,
  hasAddedPermissions,
  loadPermissionsState,
  savePermissionsState,
} from './permissions-state.ts';
import { listInstalledPlugins } from './plugins.ts';
import { loadSettings, updateSettings } from './settings.ts';
import { findAvailableUpdates, StoreCatalogClient } from './store/catalog.ts';
import { StoreError } from './store/errors.ts';
import { PluginInstaller } from './store/installer.ts';
import { createTokenStore, type TokenCipher } from './token-store.ts';
import { TrayController } from './tray.ts';
import { AppUpdaterController } from './updater.ts';

const IS_SMOKE = process.env.MODDISCORDBOT_SMOKE === '1';
const SAFE_MODE = process.argv.includes('--safe-mode');

app.setName('ModDiscordBot');
if (process.platform === 'win32') {
  app.setAppUserModelId('io.github.ddd000987.moddiscordbot');
}

const gotSingleInstanceLock = IS_SMOKE ? true : app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

function resolveDataDir(): string {
  if (app.isPackaged) {
    return app.getPath('userData');
  }
  const repoRoot = path.resolve(app.getAppPath(), '..', '..');
  return path.join(repoRoot, '.dev-data', 'desktop');
}

function resolveBotPath(): string {
  return path.resolve(import.meta.dirname, '..', 'bot', 'bot.mjs');
}

function getSystemLocales(): string[] {
  const preferred = app.getPreferredSystemLanguages();
  const locale = app.getLocale();
  return [...preferred, locale];
}

function createElectronCipher(): TokenCipher {
  return {
    isAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (plainText) => safeStorage.encryptString(plainText),
    decrypt: (encrypted) => safeStorage.decryptString(encrypted),
  };
}

let mainWindow: BrowserWindow | null = null;
let tray: TrayController | null = null;
let botManager: BotProcessManager | null = null;
let isQuitting = false;
let needsRestart = false;
let pluginUpdatesCount = 0;
let configError: string | null = null;

function broadcast(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow();
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function resolveAppIcon(): string {
  const candidates = [
    path.join(process.resourcesPath, 'icon.ico'),
    path.join(app.getAppPath(), 'resources', 'icon.ico'),
    path.resolve(import.meta.dirname, '..', '..', 'resources', 'icon.ico'),
  ];
  return candidates.find((file) => fs.existsSync(file)) ?? candidates[1];
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    icon: resolveAppIcon(),
    width: 900,
    height: 640,
    minWidth: 760,
    minHeight: 520,
    show: false,
    autoHideMenuBar: true,
    title: 'ModDiscordBot',
    webPreferences: {
      preload: path.join(import.meta.dirname, '..', 'preload', 'index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.setMenuBarVisibility(false);

  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (!app.isPackaged && devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(import.meta.dirname, '..', 'renderer', 'index.html'));
  }

  return win;
}

app.on('second-instance', () => {
  showMainWindow();
});

app.on('window-all-closed', () => {
  // Keep running in the tray; quit only from the tray menu.
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);

  const dataDir = resolveDataDir();
  fs.mkdirSync(dataDir, { recursive: true });
  const logsDir = path.join(dataDir, 'logs');
  fs.mkdirSync(logsDir, { recursive: true });

  const tokenStore = createTokenStore(dataDir, createElectronCipher());
  let settings = loadSettings(dataDir);
  let startupState = loadStartupState(dataDir);
  let permissionsState = loadPermissionsState(dataDir);

  const availableLanguages = getAvailableLanguages();
  let resolvedLanguage = resolveAppLanguage(
    settings.language,
    getSystemLocales(),
    availableLanguages,
  );

  const computeNeedsReinvite = () => {
    if (SAFE_MODE) return false;
    const currentPerms = collectEnabledPermissions(listInstalledPlugins(dataDir, []));
    return hasAddedPermissions(permissionsState.lastOnlinePermissions, currentPerms);
  };
  let needsReinvite = computeNeedsReinvite();

  const updateNeedsRestart = (next: boolean) => {
    needsRestart = next;
    broadcast('app:needsRestart', needsRestart);
  };

  const showNotification = (title: string, body: string, onClick?: () => void) => {
    if (IS_SMOKE || !Notification.isSupported()) return;
    const notification = new Notification({ title, body, icon: resolveAppIcon() });
    if (onClick) {
      notification.on('click', onClick);
    }
    notification.show();
  };

  const applyLoginItemSettings = (current: AppSettings) => {
    if (IS_SMOKE) return;
    try {
      app.setLoginItemSettings({
        openAtLogin: current.launchAtLogin,
        args: ['--hidden'],
      });
    } catch {
      // Ignore on unsupported environments
    }
  };
  applyLoginItemSettings(settings);

  const quitApp = async () => {
    if (isQuitting) return;
    isQuitting = true;
    await botManager?.stop();
    tray?.destroy();
    app.quit();
  };

  const restartApp = async (options?: { normalMode?: boolean }) => {
    if (isQuitting) return;
    isQuitting = true;
    await botManager?.stop();
    tray?.destroy();
    if (options?.normalMode) {
      const args = process.argv.slice(1).filter((arg) => arg !== '--safe-mode');
      app.relaunch({ args });
    } else {
      app.relaunch();
    }
    app.exit(0);
  };

  const electronFetch = (
    url: string,
    init?: { signal?: AbortSignal; headers?: Record<string, string> },
  ) => net.fetch(url, init);

  const catalogClient = new StoreCatalogClient({
    dataDir,
    fetchFn: electronFetch,
    onLog: (level, message) => {
      broadcast('bot:log', {
        timestamp: new Date().toISOString(),
        level,
        scope: 'store',
        message,
      });
    },
  });

  const refreshPluginUpdatesCount = () => {
    const installed = listInstalledPlugins(dataDir, botManager?.getPlugins() ?? []);
    const updates = findAvailableUpdates(catalogClient.getCached(), installed, API_VERSION);
    pluginUpdatesCount = Object.keys(updates).length;
    tray?.update({ pluginUpdatesCount });
    broadcast('store:updates', pluginUpdatesCount);
    return updates;
  };

  const installer = new PluginInstaller({
    dataDir,
    fetchFn: electronFetch,
    onChanged: (change) => {
      if (change.type === 'install') {
        startupState = recordRecentPlugins(startupState, change.pluginIds);
      } else {
        for (const id of change.pluginIds) {
          startupState = removeRecentPlugin(startupState, id);
        }
      }
      saveStartupState(dataDir, startupState);
      updateNeedsRestart(true);
      const merged = listInstalledPlugins(dataDir, botManager?.getPlugins() ?? []);
      broadcast('bot:plugins', merged);
      refreshPluginUpdatesCount();
    },
  });

  const updater = new AppUpdaterController({
    isPackaged: app.isPackaged,
    onStatusChange: (status) => {
      broadcast('updater:status', status);
    },
    onUpdateAvailable: (version) => {
      showNotification(
        translate(resolvedLanguage, 'app.name'),
        translate(resolvedLanguage, 'notification.appUpdateAvailable', { version }),
        () => showMainWindow(),
      );
    },
    beforeQuitAndInstall: async () => {
      isQuitting = true;
      await botManager?.stop();
      tray?.destroy();
    },
  });

  botManager = new BotProcessManager({
    botPath: resolveBotPath(),
    dataDir,
    safeMode: SAFE_MODE,
    getToken: () => tokenStore.loadToken(),
    getAutoConnect: () => settings.autoConnect,
    onStateChange: (state) => {
      tray?.update({ status: state.status });
      broadcast('bot:state', state);

      if (state.status === 'online' && !SAFE_MODE) {
        const currentPerms = collectEnabledPermissions(listInstalledPlugins(dataDir, []));
        if (permissionsState.lastOnlinePermissions === null) {
          permissionsState = { lastOnlinePermissions: currentPerms };
          savePermissionsState(dataDir, permissionsState);
          needsReinvite = false;
        } else if (!hasAddedPermissions(permissionsState.lastOnlinePermissions, currentPerms)) {
          permissionsState = { lastOnlinePermissions: currentPerms };
          savePermissionsState(dataDir, permissionsState);
          needsReinvite = false;
        } else {
          needsReinvite = true;
        }
        broadcast('bot:needsReinvite', needsReinvite);
      }
    },
    onPluginsChange: (runtimePlugins) => {
      const merged = listInstalledPlugins(dataDir, runtimePlugins);
      broadcast('bot:plugins', merged);
    },
    onLog: (entry) => {
      broadcast('bot:log', entry);
    },
    onReady: (plugins, err) => {
      configError = err ?? null;
      broadcast('app:configError', configError);
      if (configError && !IS_SMOKE) {
        showNotification(
          translate(resolvedLanguage, 'notification.configErrorTitle'),
          translate(resolvedLanguage, 'notification.configErrorBody', { error: configError }),
          () => showMainWindow(),
        );
      }
      if (IS_SMOKE) {
        process.stdout.write(`smoke: bot ready (${plugins.length} plugins, safeMode=${SAFE_MODE})\n`);
        for (const p of plugins) {
          const errPart = p.error ? ` error=${p.error}` : '';
          process.stdout.write(`smoke: plugin ${p.id} state=${p.state}${errPart}\n`);
        }
        void (async () => {
          isQuitting = true;
          await botManager?.stop();
          tray?.destroy();
          app.exit(0);
        })();
      }
    },
    onHealthy: () => {
      if (SAFE_MODE) return;
      startupState = markHealthyRun(startupState);
      saveStartupState(dataDir, startupState);
    },
    onCrash: () => {
      if (SAFE_MODE) return false;
      const decision = evaluateCrashGuard(startupState);
      startupState = decision.nextState;
      saveStartupState(dataDir, startupState);

      if (decision.pluginsToDisable.length === 0) {
        return false;
      }

      const installed = listInstalledPlugins(dataDir, botManager?.getPlugins() ?? []);
      const byId = new Map(installed.map((p) => [p.id, p]));
      const displayNames: string[] = [];

      for (const pluginId of decision.pluginsToDisable) {
        setPluginEnabledInConfig(dataDir, pluginId, false);
        const info = byId.get(pluginId);
        displayNames.push(info ? pickLocalizedText(info.name, resolvedLanguage) : pluginId);
      }

      const namesText = displayNames.join(', ');
      const notice = translate(resolvedLanguage, 'notification.crashGuardBody', { name: namesText });
      showNotification(
        translate(resolvedLanguage, 'notification.crashGuardTitle'),
        notice,
        () => showMainWindow(),
      );
      broadcast('bot:log', {
        timestamp: new Date().toISOString(),
        level: 'warn',
        scope: 'crash-guard',
        message: notice,
      });

      const updatedPlugins = listInstalledPlugins(dataDir, botManager?.getPlugins() ?? []);
      broadcast('bot:plugins', updatedPlugins);

      if (decision.shouldRestartBot) {
        botManager?.restartNow();
        return true;
      }
      return false;
    },
  });

  if (!IS_SMOKE) {
    tray = new TrayController(
      {
        status: botManager.getState().status,
        hasToken: tokenStore.getStatus().hasToken,
        language: resolvedLanguage,
        pluginUpdatesCount,
      },
      {
        onOpenSettings: () => showMainWindow(),
        onConnect: () => botManager?.connect(),
        onDisconnect: () => botManager?.disconnect(),
        onRestart: () => {
          void restartApp();
        },
        onQuit: () => {
          void quitApp();
        },
      },
    );
  }

  ipcMain.handle('app:getInitialData', (): InitialAppData => {
    const runtimePlugins = botManager?.getPlugins() ?? [];
    return {
      state: botManager?.getState() ?? { status: 'stopped' },
      token: tokenStore.getStatus(),
      settings,
      resolvedLanguage,
      availableLanguages,
      plugins: listInstalledPlugins(dataDir, runtimePlugins),
      logs: botManager?.getLogs() ?? [],
      appVersion: app.getVersion(),
      apiVersion: API_VERSION,
      needsRestart,
      safeMode: SAFE_MODE,
      configError,
      needsReinvite,
      pluginUpdatesCount,
      appUpdate: updater.getStatus(),
    };
  });

  ipcMain.handle('bot:saveTokenAndConnect', (_event, token: string) => {
    const status = tokenStore.saveToken(token);
    tray?.update({ hasToken: status.hasToken });
    broadcast('bot:token', status);
    if (status.hasToken) {
      botManager?.connect(token.trim());
    }
    return status;
  });

  ipcMain.handle('bot:connect', () => {
    botManager?.connect();
  });

  ipcMain.handle('bot:disconnect', () => {
    botManager?.disconnect();
  });

  ipcMain.handle('bot:retry', () => {
    botManager?.retry();
  });

  ipcMain.handle('bot:openInviteUrl', async () => {
    const url = await botManager?.requestInvite();
    if (url) {
      await shell.openExternal(url);
      if (!SAFE_MODE) {
        const currentPerms = collectEnabledPermissions(listInstalledPlugins(dataDir, []));
        permissionsState = { lastOnlinePermissions: currentPerms };
        savePermissionsState(dataDir, permissionsState);
        needsReinvite = false;
        broadcast('bot:needsReinvite', false);
      }
      return true;
    }
    return false;
  });

  ipcMain.handle('app:openExternal', async (_event, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('app:openLogsFolder', async () => {
    fs.mkdirSync(logsDir, { recursive: true });
    await shell.openPath(logsDir);
  });

  ipcMain.handle('plugins:setEnabled', (_event, pluginId: string, enabled: boolean) => {
    setPluginEnabledInConfig(dataDir, pluginId, enabled);
    if (enabled) {
      startupState = recordRecentPlugins(startupState, [pluginId]);
    } else {
      startupState = removeRecentPlugin(startupState, pluginId);
    }
    saveStartupState(dataDir, startupState);
    updateNeedsRestart(true);
    const plugins = listInstalledPlugins(dataDir, botManager?.getPlugins() ?? []);
    broadcast('bot:plugins', plugins);
    return { plugins, needsRestart };
  });

  ipcMain.handle(
    'plugins:setConfig',
    (_event, pluginId: string, values: Record<string, unknown>): PluginConfigResult => {
      const installed = listInstalledPlugins(dataDir, botManager?.getPlugins() ?? []);
      const plugin = installed.find((p) => p.id === pluginId);
      if (!plugin || plugin.invalidManifest || !plugin.configSchema || plugin.configSchema.length === 0) {
        return { ok: false, errors: { _: 'not_found' } };
      }

      if (typeof values !== 'object' || values === null || Array.isArray(values)) {
        return { ok: false, errors: { _: 'invalid' } };
      }

      const errors = validateConfigValues(plugin.configSchema, values);
      if (Object.keys(errors).length > 0) {
        return { ok: false, errors };
      }

      try {
        setPluginConfigInConfig(dataDir, pluginId, values);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, errors: { _: message } };
      }

      updateNeedsRestart(true);
      const plugins = listInstalledPlugins(dataDir, botManager?.getPlugins() ?? []);
      broadcast('bot:plugins', plugins);
      return { ok: true, plugins, needsRestart };
    },
  );

  ipcMain.handle('settings:update', (_event, patch: Partial<AppSettings>) => {
    settings = updateSettings(dataDir, patch);
    resolvedLanguage = resolveAppLanguage(
      settings.language,
      getSystemLocales(),
      availableLanguages,
    );
    applyLoginItemSettings(settings);
    tray?.update({ language: resolvedLanguage });
    const payload = { settings, resolvedLanguage };
    broadcast('settings:change', payload);
    return payload;
  });

  ipcMain.handle('app:restart', async (_event, options?: { normalMode?: boolean }) => {
    await restartApp(options);
  });

  ipcMain.handle('store:fetchCatalog', async (_event, _forceRefresh?: boolean): Promise<StoreFetchResult> => {
    const result = await catalogClient.fetch(settings.storeUrl);
    const updatesAvailable = refreshPluginUpdatesCount();
    return {
      catalog: result.catalog,
      fromCache: result.fromCache,
      error: result.error,
      updatesAvailable,
    };
  });

  ipcMain.handle('store:install', async (_event, pluginId: string): Promise<StoreActionResult> => {
    const catalog = catalogClient.getCached();
    if (!catalog) {
      return {
        ok: false,
        errorCode: 'NETWORK',
        errorMessage: 'Store catalog is not loaded yet.',
      };
    }

    try {
      const { installed } = await installer.install(pluginId, catalog, (progress) => {
        broadcast('store:progress', progress);
      });
      broadcast('store:progress', null);
      const plugins = listInstalledPlugins(dataDir, botManager?.getPlugins() ?? []);
      return {
        ok: true,
        installed,
        plugins,
        needsRestart,
      };
    } catch (err) {
      broadcast('store:progress', null);
      if (err instanceof StoreError) {
        return {
          ok: false,
          errorCode: err.code,
          errorMessage: err.message,
          dependents: err.dependents,
        };
      }
      return {
        ok: false,
        errorCode: 'DISK',
        errorMessage: err instanceof Error ? err.message : String(err),
      };
    }
  });

  ipcMain.handle('store:remove', async (_event, pluginId: string): Promise<StoreActionResult> => {
    try {
      broadcast('store:progress', {
        targetId: pluginId,
        pluginId,
        phase: 'removing',
        receivedBytes: 0,
        totalBytes: 0,
        stepIndex: 0,
        totalSteps: 1,
      });
      await installer.remove(pluginId);
      broadcast('store:progress', null);
      const plugins = listInstalledPlugins(dataDir, botManager?.getPlugins() ?? []);
      return {
        ok: true,
        plugins,
        needsRestart,
      };
    } catch (err) {
      broadcast('store:progress', null);
      if (err instanceof StoreError) {
        return {
          ok: false,
          errorCode: err.code,
          errorMessage: err.message,
          dependents: err.dependents,
        };
      }
      return {
        ok: false,
        errorCode: 'DISK',
        errorMessage: err instanceof Error ? err.message : String(err),
      };
    }
  });

  ipcMain.handle('updater:check', async () => updater.checkForUpdates());
  ipcMain.handle('updater:downloadAndInstall', async () => updater.downloadAndInstall());

  botManager.start();

  if (!IS_SMOKE && settings.checkUpdates) {
    void catalogClient.fetch(settings.storeUrl).then(() => {
      refreshPluginUpdatesCount();
    });
    if (app.isPackaged) {
      void updater.checkForUpdates();
    }
  }

  if (!IS_SMOKE && !tokenStore.getStatus().hasToken && Notification.isSupported()) {
    showNotification(
      translate(resolvedLanguage, 'notification.setupTitle'),
      translate(resolvedLanguage, 'notification.setupBody'),
      () => showMainWindow(),
    );
  }
});
