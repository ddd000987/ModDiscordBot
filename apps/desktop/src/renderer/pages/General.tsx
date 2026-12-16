import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AppSettings, AppUpdateStatus, LogEntry } from '../../shared/types.ts';

const DEFAULT_STORE_URL =
  'https://github.com/ddd000987/ModDiscordBot-plugins/releases/download/store/index.json';

interface GeneralPageProps {
  settings: AppSettings;
  availableLanguages: string[];
  logs: LogEntry[];
  appVersion: string;
  appUpdate: AppUpdateStatus;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onOpenLogsFolder: () => Promise<void>;
  onCheckAppUpdates: () => Promise<void>;
  onInstallAppUpdate: () => Promise<void>;
}

function formatLogLine(entry: LogEntry): string {
  return `${entry.timestamp} [${entry.level}] ${entry.scope}: ${entry.message}`;
}

export function GeneralPage({
  settings,
  availableLanguages,
  logs,
  appVersion,
  appUpdate,
  onUpdateSettings,
  onOpenLogsFolder,
  onCheckAppUpdates,
  onInstallAppUpdate,
}: GeneralPageProps) {
  const { t } = useTranslation();
  const logsEndRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [storeUrlInput, setStoreUrlInput] = useState(settings.storeUrl);
  const [storeUrlSaved, setStoreUrlSaved] = useState(false);

  useEffect(() => {
    setStoreUrlInput(settings.storeUrl);
  }, [settings.storeUrl]);

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [logs.length]);

  async function handleCopyLogs() {
    const text = logs.map(formatLogLine).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  async function handleSaveStoreUrl() {
    await onUpdateSettings({ storeUrl: storeUrlInput.trim() || DEFAULT_STORE_URL });
    setStoreUrlSaved(true);
    setTimeout(() => setStoreUrlSaved(false), 1800);
  }

  async function handleResetStoreUrl() {
    setStoreUrlInput(DEFAULT_STORE_URL);
    await onUpdateSettings({ storeUrl: DEFAULT_STORE_URL });
    setStoreUrlSaved(true);
    setTimeout(() => setStoreUrlSaved(false), 1800);
  }

  const isCheckingUpdate = appUpdate.state === 'checking';
  const isDownloadingUpdate = appUpdate.state === 'downloading' || appUpdate.state === 'downloaded';

  return (
    <div className="page">
      <div className="page-header">
        <h1>{t('general.title')}</h1>
        <p>{t('general.subtitle')}</p>
      </div>

      <section className="card">
        <div className="setting-row">
          <div className="setting-info">
            <label className="setting-label" htmlFor="language-select">
              {t('general.language.label')}
            </label>
            <span className="muted">{t('general.language.description')}</span>
          </div>

          <select
            id="language-select"
            className="select-input"
            value={settings.language}
            onChange={(e) => void onUpdateSettings({ language: e.target.value })}
          >
            <option value="system">{t('general.language.system')}</option>
            {availableLanguages.map((lang) => (
              <option key={lang} value={lang}>
                {t(`general.language.${lang}`, { defaultValue: lang })}
              </option>
            ))}
          </select>
        </div>

        <div className="setting-row">
          <div className="setting-info">
            <span className="setting-label">{t('general.startup.launchAtLogin')}</span>
            <span className="muted">{t('general.startup.launchAtLoginDesc')}</span>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={settings.launchAtLogin}
              onChange={(e) => void onUpdateSettings({ launchAtLogin: e.target.checked })}
            />
            <span className="switch-track" />
          </label>
        </div>

        <div className="setting-row">
          <div className="setting-info">
            <span className="setting-label">{t('general.startup.autoConnect')}</span>
            <span className="muted">{t('general.startup.autoConnectDesc')}</span>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={settings.autoConnect}
              onChange={(e) => void onUpdateSettings({ autoConnect: e.target.checked })}
            />
            <span className="switch-track" />
          </label>
        </div>

        <div className="setting-row">
          <div className="setting-info">
            <span className="setting-label">{t('general.startup.checkUpdates')}</span>
            <span className="muted">{t('general.startup.checkUpdatesDesc')}</span>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={settings.checkUpdates}
              onChange={(e) => void onUpdateSettings({ checkUpdates: e.target.checked })}
            />
            <span className="switch-track" />
          </label>
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">{t('general.updates.title')}</h2>
        <div className="actions-row">
          <button
            type="button"
            className="btn"
            disabled={isCheckingUpdate || isDownloadingUpdate}
            onClick={() => void onCheckAppUpdates()}
          >
            {t('general.updates.checkButton')}
          </button>

          {appUpdate.state === 'available' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void onInstallAppUpdate()}
            >
              {t('general.updates.updateButton')}
            </button>
          )}
        </div>

        {appUpdate.state === 'checking' && (
          <div className="muted">{t('general.updates.checking')}</div>
        )}
        {appUpdate.state === 'up-to-date' && (
          <div className="muted">{t('general.updates.upToDate')}</div>
        )}
        {appUpdate.state === 'available' && (
          <div>{t('general.updates.available', { version: appUpdate.version })}</div>
        )}
        {appUpdate.state === 'downloading' && (
          <div className="progress-wrap">
            <div className="muted">
              {t('general.updates.downloading', {
                version: appUpdate.version,
                percent: appUpdate.percent,
              })}
            </div>
            <div
              className="progress-bar"
              role="progressbar"
              aria-valuenow={appUpdate.percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="progress-fill" style={{ width: `${appUpdate.percent}%` }} />
            </div>
          </div>
        )}
        {appUpdate.state === 'downloaded' && (
          <div className="muted">
            {t('general.updates.downloaded', { version: appUpdate.version })}
          </div>
        )}
        {appUpdate.state === 'unsupported' && (
          <div className="muted">{t('general.updates.unsupported')}</div>
        )}
        {appUpdate.state === 'error' && (
          <div className="plugin-error">
            {t('general.updates.error', { message: appUpdate.message })}
          </div>
        )}
      </section>

      <section className="card">
        <details>
          <summary className="advanced-summary">{t('general.advanced.title')}</summary>
          <div className="advanced-body">
            <label className="field-label" htmlFor="store-url-input">
              {t('general.advanced.storeUrl')}
            </label>
            <div className="muted">{t('general.advanced.storeUrlDesc')}</div>
            <div className="input-row">
              <input
                id="store-url-input"
                type="url"
                className="text-input"
                value={storeUrlInput}
                onChange={(e) => setStoreUrlInput(e.target.value)}
                spellCheck={false}
              />
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleSaveStoreUrl()}
              >
                {storeUrlSaved ? t('general.advanced.saved') : t('general.advanced.save')}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => void handleResetStoreUrl()}
              >
                {t('general.advanced.reset')}
              </button>
            </div>
          </div>
        </details>
      </section>

      <section className="card">
        <div className="logs-header">
          <h2 className="card-title">{t('general.logs.title')}</h2>
          <div className="actions-row">
            <button
              type="button"
              className="btn"
              onClick={() => void onOpenLogsFolder()}
            >
              {t('general.logs.openFolder')}
            </button>
            <button
              type="button"
              className="btn"
              disabled={logs.length === 0}
              onClick={() => void handleCopyLogs()}
            >
              {copied ? t('general.logs.copied') : t('general.logs.copy')}
            </button>
          </div>
        </div>

        <div className="logs-viewer" role="log" aria-live="polite">
          {logs.length === 0 ? (
            <span className="muted">{t('general.logs.empty')}</span>
          ) : (
            logs.map((entry, idx) => (
              <div key={`${entry.timestamp}-${idx}`} className={`log-line ${entry.level}`}>
                {formatLogLine(entry)}
              </div>
            ))
          )}
          <div ref={logsEndRef} />
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">{t('general.about.title')}</h2>
        <div>
          <strong>{t('app.name')}</strong>{' '}
          <span className="muted">{t('app.version', { version: appVersion })}</span>
        </div>
        <div className="muted">{t('general.about.description')}</div>
        <div className="muted">{t('general.about.linksPlaceholder')}</div>
      </section>
    </div>
  );
}
