import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AppSettings,
  AppUpdateStatus,
  DesktopBotState,
  InstalledPlugin,
  LogEntry,
  PluginConfigResult,
  StoreOperationProgress,
  TokenStatus,
} from '../shared/types.ts';
import { DEFAULT_STORE_URL } from '@moddiscordbot/store/url';
import { Icon } from './Icon.tsx';
import { Mascot } from './Mascot.tsx';
import i18n from './i18n.ts';
import { BotPage } from './pages/Bot.tsx';
import { GeneralPage } from './pages/General.tsx';
import { PluginsPage } from './pages/Plugins.tsx';
import { StorePage } from './pages/Store.tsx';

type NavTab = 'bot' | 'store' | 'plugins' | 'general';

const MAX_RENDERER_LOGS = 500;

export function App() {
  const { t } = useTranslation();
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'system');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }, [theme]);

  const [activeTab, setActiveTab] = useState<NavTab>('bot');
  const [botState, setBotState] = useState<DesktopBotState>({ status: 'stopped' });
  const [token, setToken] = useState<TokenStatus>({ hasToken: false, hint: null });
  const [settings, setSettings] = useState<AppSettings>({
    language: 'system',
    launchAtLogin: false,
    autoConnect: true,
    checkUpdates: true,
    storeUrl: DEFAULT_STORE_URL,
    storeTrustNoticeDismissed: false,
  });
  const [resolvedLanguage, setResolvedLanguage] = useState('en');
  const [availableLanguages, setAvailableLanguages] = useState<string[]>(['en']);
  const [plugins, setPlugins] = useState<InstalledPlugin[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [appVersion, setAppVersion] = useState('0.1.0');
  const [apiVersion, setApiVersion] = useState(1);
  const [needsRestart, setNeedsRestart] = useState(false);
  const [safeMode, setSafeMode] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [needsReinvite, setNeedsReinvite] = useState(false);
  const [pluginUpdatesCount, setPluginUpdatesCount] = useState(0);
  const [storeProgress, setStoreProgress] = useState<StoreOperationProgress | null>(null);
  const [appUpdate, setAppUpdate] = useState<AppUpdateStatus>({ state: 'idle' });

  useEffect(() => {
    let mounted = true;

    void window.api.getInitialData().then((data) => {
      if (!mounted) return;
      setBotState(data.state);
      setToken(data.token);
      setSettings(data.settings);
      setResolvedLanguage(data.resolvedLanguage);
      setAvailableLanguages(data.availableLanguages);
      setPlugins(data.plugins);
      setLogs(data.logs);
      setAppVersion(data.appVersion);
      setApiVersion(data.apiVersion);
      setNeedsRestart(data.needsRestart);
      setSafeMode(data.safeMode);
      setConfigError(data.configError);
      setNeedsReinvite(data.needsReinvite);
      setPluginUpdatesCount(data.pluginUpdatesCount);
      setAppUpdate(data.appUpdate);
      void i18n.changeLanguage(data.resolvedLanguage);
    });

    const unsubState = window.api.onStateChange((next) => setBotState(next));
    const unsubToken = window.api.onTokenChange((next) => setToken(next));
    const unsubPlugins = window.api.onPluginsChange((next) => setPlugins(next));
    const unsubLog = window.api.onLog((entry) => {
      setLogs((prev) => {
        const next = [...prev, entry];
        return next.length > MAX_RENDERER_LOGS
          ? next.slice(next.length - MAX_RENDERER_LOGS)
          : next;
      });
    });
    const unsubSettings = window.api.onSettingsChange((payload) => {
      setSettings(payload.settings);
      setResolvedLanguage(payload.resolvedLanguage);
      void i18n.changeLanguage(payload.resolvedLanguage);
    });
    const unsubRestart = window.api.onNeedsRestartChange((next) => setNeedsRestart(next));
    const unsubConfigError = window.api.onConfigErrorChange((next) => setConfigError(next));
    const unsubReinvite = window.api.onNeedsReinviteChange((next) => setNeedsReinvite(next));
    const unsubProgress = window.api.onStoreProgress((next) => setStoreProgress(next));
    const unsubUpdates = window.api.onPluginUpdatesChange((count) => setPluginUpdatesCount(count));
    const unsubAppUpdate = window.api.onAppUpdateChange((status) => setAppUpdate(status));

    return () => {
      mounted = false;
      unsubState();
      unsubToken();
      unsubPlugins();
      unsubLog();
      unsubSettings();
      unsubRestart();
      unsubConfigError();
      unsubReinvite();
      unsubProgress();
      unsubUpdates();
      unsubAppUpdate();
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = resolvedLanguage;
  }, [resolvedLanguage]);

  async function handleSaveTokenAndConnect(rawToken: string) {
    const status = await window.api.saveTokenAndConnect(rawToken);
    setToken(status);
  }

  async function handleTogglePlugin(pluginId: string, enabled: boolean) {
    const result = await window.api.setPluginEnabled(pluginId, enabled);
    setPlugins(result.plugins);
    setNeedsRestart(result.needsRestart);
  }

  async function handleSavePluginConfig(
    pluginId: string,
    values: Record<string, unknown>,
  ): Promise<PluginConfigResult> {
    const result = await window.api.setPluginConfig(pluginId, values);
    if (result.ok) {
      setPlugins(result.plugins);
      setNeedsRestart(result.needsRestart);
    }
    return result;
  }

  async function handleUpdateSettings(patch: Partial<AppSettings>) {
    const result = await window.api.updateSettings(patch);
    setSettings(result.settings);
    setResolvedLanguage(result.resolvedLanguage);
    await i18n.changeLanguage(result.resolvedLanguage);
  }

  const navItems: Array<{ id: NavTab; label: string; dot?: boolean }> = [
    { id: 'bot', label: t('nav.bot') },
    { id: 'store', label: t('nav.store'), dot: pluginUpdatesCount > 0 },
    { id: 'plugins', label: t('nav.plugins') },
    { id: 'general', label: t('nav.general') },
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <Mascot compact />
          <span className="brand-name">{t('app.name')}</span>
        </div>

        <nav className="nav-list" aria-label={t('nav.main')}>
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item${activeTab === item.id ? ' active' : ''}`}
              aria-current={activeTab === item.id ? 'page' : undefined}
              onClick={() => setActiveTab(item.id)}
            >
              <Icon name={item.id} size={19} />
              <span>{item.label}</span>
              {item.dot && <span className="nav-dot" aria-label={t('tray.updatesAvailable', { count: pluginUpdatesCount })} />}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="theme-picker" role="group" aria-label={t('theme.title')}>
            {(['light', 'system', 'dark'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={theme === mode}
                title={t(`theme.${mode}`)}
                aria-label={t(`theme.${mode}`)}
                onClick={() => setTheme(mode)}
              >
                <Icon name={mode} size={16} />
              </button>
            ))}
          </div>
          <div className="sidebar-status">
            <span className={`status-dot ${botState.status}`} />
            {t(`status.${botState.status}`)}
            <small>v{appVersion}</small>
          </div>
        </div>
      </aside>

      <main key={activeTab} className="content-area">
        {safeMode && (
          <div className="global-banner banner-safe" role="alert">
            <span>{t('safeMode.banner')}</span>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void window.api.restartApp({ normalMode: true })}
            >
              {t('safeMode.restartNormally')}
            </button>
          </div>
        )}

        {configError && (
          <div className="global-banner banner-safe" role="alert">
            <span>{t('configError.banner', { error: configError })}</span>
          </div>
        )}

        {activeTab === 'bot' && (
          <BotPage
            autoConnect={settings.autoConnect}
            onAutoConnect={(autoConnect) => handleUpdateSettings({ autoConnect })}
            state={botState}
            token={token}
            needsReinvite={needsReinvite}
            onSaveTokenAndConnect={handleSaveTokenAndConnect}
            onConnect={() => window.api.connect()}
            onDisconnect={() => window.api.disconnect()}
            onRetry={() => window.api.retryBot()}
            onOpenInvite={async () => {
              await window.api.openInviteUrl();
            }}
            onOpenExternal={(url) => window.api.openExternal(url)}
          />
        )}

        {activeTab === 'store' && (
          <StorePage
            plugins={plugins}
            language={resolvedLanguage}
            apiVersion={apiVersion}
            needsRestart={needsRestart}
            trustNoticeDismissed={settings.storeTrustNoticeDismissed}
            progress={storeProgress}
            onDismissTrustNotice={() => handleUpdateSettings({ storeTrustNoticeDismissed: true })}
            onRestart={() => window.api.restartApp()}
          />
        )}

        {activeTab === 'plugins' && (
          <PluginsPage
            onBrowse={() => setActiveTab('store')}
            plugins={plugins}
            language={resolvedLanguage}
            needsRestart={needsRestart}
            onTogglePlugin={handleTogglePlugin}
            onSavePluginConfig={handleSavePluginConfig}
            onRestart={() => window.api.restartApp()}
          />
        )}

        {activeTab === 'general' && (
          <GeneralPage
            settings={settings}
            availableLanguages={availableLanguages}
            logs={logs}
            appVersion={appVersion}
            appUpdate={appUpdate}
            onUpdateSettings={handleUpdateSettings}
            onOpenLogsFolder={() => window.api.openLogsFolder()}
            onCheckAppUpdates={async () => {
              const status = await window.api.checkForAppUpdates();
              setAppUpdate(status);
            }}
            onInstallAppUpdate={async () => {
              const status = await window.api.downloadAndInstallAppUpdate();
              setAppUpdate(status);
            }}
          />
        )}
      </main>
    </div>
  );
}
