import { Icon } from '../Icon.tsx';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { pickLocalizedText } from '../../shared/i18n.ts';
import type {
  InstalledPlugin,
  StoreActionResult,
  StoreCatalog,
  StoreOperationProgress,
  StorePluginEntry,
} from '../../shared/types.ts';

interface StorePageProps {
  plugins: InstalledPlugin[];
  language: string;
  apiVersion: number;
  needsRestart: boolean;
  trustNoticeDismissed: boolean;
  progress: StoreOperationProgress | null;
  onDismissTrustNotice: () => Promise<void>;
  onRestart: () => Promise<void>;
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function humanizePermissionFallback(perm: string): string {
  return perm.replace(/([a-z])([A-Z])/g, '$1 $2');
}

export function StorePage({
  plugins,
  language,
  apiVersion,
  needsRestart,
  trustNoticeDismissed,
  progress,
  onDismissTrustNotice,
  onRestart,
}: StorePageProps) {
  const { t, i18n } = useTranslation();
  const [catalog, setCatalog] = useState<StoreCatalog | null>(null);
  const [updatesAvailable, setUpdatesAvailable] = useState<Record<string, string>>({});
  const [fromCache, setFromCache] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [busyPluginId, setBusyPluginId] = useState<string | null>(null);
  const [pluginErrors, setPluginErrors] = useState<Record<string, string>>({});
  const [confirmRemove, setConfirmRemove] = useState<StorePluginEntry | null>(null);

  const loadCatalog = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    try {
      const result = await window.api.fetchStoreCatalog(forceRefresh);
      setCatalog(result.catalog);
      setUpdatesAvailable(result.updatesAvailable);
      setFromCache(result.fromCache);
      setFetchError(result.error ?? null);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog(false);
  }, [loadCatalog]);

  const installedById = useMemo(
    () => new Map(plugins.map((p) => [p.id, p])),
    [plugins],
  );

  const filteredPlugins = useMemo(() => {
    if (!catalog) return [];
    const q = search.trim().toLowerCase();
    if (!q) return catalog.plugins;
    return catalog.plugins.filter((entry) => {
      const name = pickLocalizedText(entry.name, language).toLowerCase();
      const desc = pickLocalizedText(entry.description, language).toLowerCase();
      const author = (entry.author ?? '').toLowerCase();
      return (
        entry.id.toLowerCase().includes(q) ||
        name.includes(q) ||
        desc.includes(q) ||
        author.includes(q)
      );
    });
  }, [catalog, language, search]);

  function formatActionError(result: StoreActionResult): string {
    const code = result.errorCode ?? 'DISK';
    if (code === 'IN_USE') {
      return t('store.errors.IN_USE', {
        dependents: (result.dependents ?? []).join(', '),
      });
    }
    if (code === 'DEPENDENCY') {
      return t('store.errors.DEPENDENCY', {
        message: result.errorMessage ?? '',
      });
    }
    return t(`store.errors.${code}`, {
      defaultValue: result.errorMessage ?? 'Operation failed',
    });
  }

  async function handleInstall(entry: StorePluginEntry) {
    setBusyPluginId(entry.id);
    setPluginErrors((prev) => {
      const next = { ...prev };
      delete next[entry.id];
      return next;
    });
    try {
      const result = await window.api.installStorePlugin(entry.id);
      if (!result.ok) {
        setPluginErrors((prev) => ({ ...prev, [entry.id]: formatActionError(result) }));
      } else {
        setUpdatesAvailable((prev) => {
          const next = { ...prev };
          for (const id of result.installed ?? [entry.id]) {
            delete next[id];
          }
          return next;
        });
      }
    } catch (err) {
      setPluginErrors((prev) => ({
        ...prev,
        [entry.id]: err instanceof Error ? err.message : String(err),
      }));
    } finally {
      setBusyPluginId(null);
    }
  }

  async function handleRemove(entry: StorePluginEntry) {
    setConfirmRemove(null);
    setBusyPluginId(entry.id);
    setPluginErrors((prev) => {
      const next = { ...prev };
      delete next[entry.id];
      return next;
    });
    try {
      const result = await window.api.removeStorePlugin(entry.id);
      if (!result.ok) {
        setPluginErrors((prev) => ({ ...prev, [entry.id]: formatActionError(result) }));
      }
    } catch (err) {
      setPluginErrors((prev) => ({
        ...prev,
        [entry.id]: err instanceof Error ? err.message : String(err),
      }));
    } finally {
      setBusyPluginId(null);
    }
  }

  function translatePermission(perm: string): string {
    const key = `permissions.${perm}`;
    if (i18n.exists(key)) {
      return t(key);
    }
    return t('permissions.generic', { name: humanizePermissionFallback(perm) });
  }

  const isAnyBusy = busyPluginId !== null || progress !== null;

  return (
    <div className="page">
      <div className="page-header">
        <h1>{t('store.title')}</h1>
        <p>{t('store.subtitle')}</p>
      </div>

      {!trustNoticeDismissed && (
        <div className="notice-box" role="note">
          <span>{t('store.trustNotice')}</span>
          <button
            type="button"
            className="btn"
            onClick={() => void onDismissTrustNotice()}
          >
            {t('store.dismiss')}
          </button>
        </div>
      )}

      {needsRestart && (
        <div className="banner" role="status">
          <span>{t('store.restartBanner')}</span>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void onRestart()}
          >
            {t('store.restartButton')}
          </button>
        </div>
      )}

      <div className="store-toolbar">
        <Icon name="search" />
        <input
          type="search"
          className="text-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('store.searchPlaceholder')}
          aria-label={t('store.searchPlaceholder')}
        />
        <button
          type="button"
          className="btn"
          disabled={loading}
          onClick={() => void loadCatalog(true)}
        >
          <Icon name="refresh" size={16} />
          {loading ? t('store.refreshing') : t('store.refresh')}
        </button>
      </div>

      {fetchError && (
        <section className="error-box" role="alert">
          <div>{t('store.offlineBanner', { error: fetchError })}</div>
          {fromCache && <div className="muted">{t('store.cachedHint')}</div>}
          <div className="actions-row">
            <button
              type="button"
              className="btn"
              disabled={loading}
              onClick={() => void loadCatalog(true)}
            >
              {t('store.retry')}
            </button>
          </div>
        </section>
      )}

      {loading && !catalog ? (
        <section className="card empty-state">
          <p>{t('store.loading')}</p>
        </section>
      ) : filteredPlugins.length === 0 ? (
        <section className="card empty-state">
          <Icon name="search" size={32} />
          <p>{t('store.empty')}</p>
        </section>
      ) : (
        <div className="plugin-list">
          {filteredPlugins.map((entry) => {
            const name = pickLocalizedText(entry.name, language);
            const description = pickLocalizedText(entry.description, language);
            const installed = installedById.get(entry.id);
            const incompatible = entry.apiVersion !== apiVersion;
            const updateVersion = updatesAvailable[entry.id];
            const isCardBusy =
              busyPluginId === entry.id ||
              (progress !== null && progress.targetId === entry.id);
            const cardProgress =
              progress && progress.targetId === entry.id ? progress : null;
            const errorText = pluginErrors[entry.id];
            const depsList = Object.entries(entry.dependencies ?? {}).map(
              ([depId, range]) => `${depId} (${range})`,
            );

            const percent =
              cardProgress && cardProgress.totalBytes > 0
                ? Math.min(100, Math.round((cardProgress.receivedBytes / cardProgress.totalBytes) * 100))
                : cardProgress?.phase === 'downloading'
                  ? 0
                  : 100;

            return (
              <article key={entry.id} className="store-card">
                <div className="store-card-top">
                  <span className="tile"><Icon name="plugins" /></span>
                  <div className="plugin-meta">
                    <div className="plugin-title-row">
                      <span className="plugin-name">{name}</span>
                      <span className="plugin-version">
                        v{entry.version} · {formatSize(entry.size)}
                      </span>
                      {installed && !updateVersion && (
                        <span className="badge active">{t('store.installed')}</span>
                      )}
                      {installed && updateVersion && (
                        <span className="badge pending">
                          v{installed.version} → v{updateVersion}
                        </span>
                      )}
                    </div>

                    {description && <div className="muted">{description}</div>}

                    {entry.author && (
                      <div className="muted">
                        {t('store.author', { author: entry.author })}
                      </div>
                    )}

                    {depsList.length > 0 && (
                      <div className="muted">
                        {t('store.dependencies', { deps: depsList.join(', ') })}
                      </div>
                    )}
                  </div>

                  <div className="store-card-actions">
                    {incompatible ? (
                      <button type="button" className="btn" disabled>
                        {t('store.requiresNewerApp')}
                      </button>
                    ) : installed ? (
                      <>
                        {updateVersion && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={isAnyBusy}
                            onClick={() => void handleInstall(entry)}
                          >
                            {t('store.update', { version: updateVersion })}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={isAnyBusy}
                          onClick={() => setConfirmRemove(entry)}
                        >
                          {t('store.remove')}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={isAnyBusy}
                        onClick={() => void handleInstall(entry)}
                      >
                        {t('store.install')}
                      </button>
                    )}
                  </div>
                </div>

                {entry.permissions && entry.permissions.length > 0 && (
                  <div className="permission-row">
                    <span>{t('store.needsPermissions')}</span>
                    {entry.permissions.map((perm) => (
                      <span key={perm} className="permission-tag">
                        {translatePermission(perm)}
                      </span>
                    ))}
                  </div>
                )}

                {incompatible && (
                  <div className="muted">{t('store.requiresNewerAppDetail')}</div>
                )}

                {isCardBusy && cardProgress && (
                  <div className="progress-wrap">
                    <div className="muted">
                      {t(`store.progress.${cardProgress.phase}`, {
                        id: cardProgress.pluginId,
                        percent,
                      })}
                    </div>
                    <div className="progress-bar" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                      <div className="progress-fill" style={{ width: `${percent}%` }} />
                    </div>
                  </div>
                )}

                {errorText && <div className="plugin-error">{errorText}</div>}
              </article>
            );
          })}
        </div>
      )}

      {confirmRemove && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h2 className="card-title">
              {t('store.removeConfirm.title', {
                name: pickLocalizedText(confirmRemove.name, language),
              })}
            </h2>
            <p className="muted">
              {t('store.removeConfirm.body', { id: confirmRemove.id })}
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                onClick={() => setConfirmRemove(null)}
              >
                {t('store.removeConfirm.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void handleRemove(confirmRemove)}
              >
                {t('store.removeConfirm.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
