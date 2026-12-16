import { useTranslation } from 'react-i18next';
import { pickLocalizedText } from '../../shared/i18n.ts';
import type { InstalledPlugin } from '../../shared/types.ts';

interface PluginsPageProps {
  plugins: InstalledPlugin[];
  language: string;
  needsRestart: boolean;
  onTogglePlugin: (pluginId: string, enabled: boolean) => Promise<void>;
  onRestart: () => Promise<void>;
}

export function PluginsPage({
  plugins,
  language,
  needsRestart,
  onTogglePlugin,
  onRestart,
}: PluginsPageProps) {
  const { t } = useTranslation();

  return (
    <div className="page">
      <div className="page-header">
        <h1>{t('plugins.title')}</h1>
        <p>{t('plugins.subtitle')}</p>
      </div>

      {needsRestart && (
        <div className="banner" role="status">
          <span>{t('plugins.restartBanner')}</span>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void onRestart()}
          >
            {t('plugins.restartButton')}
          </button>
        </div>
      )}

      {plugins.length === 0 ? (
        <section className="card empty-state">
          <p>{t('plugins.empty')}</p>
        </section>
      ) : (
        <div className="plugin-list">
          {plugins.map((plugin) => {
            const name = pickLocalizedText(plugin.name, language);
            const description = pickLocalizedText(plugin.description, language);

            return (
              <article key={plugin.id} className="plugin-card">
                <div className="plugin-meta">
                  <div className="plugin-title-row">
                    <span className="plugin-name">{name}</span>
                    {plugin.version && (
                      <span className="plugin-version">v{plugin.version}</span>
                    )}
                    <span className={`badge ${plugin.state}`}>
                      {t(`plugins.states.${plugin.state}`)}
                    </span>
                  </div>

                  {description && <div className="muted">{description}</div>}

                  {plugin.author && (
                    <div className="muted">
                      {t('plugins.author', { author: plugin.author })}
                    </div>
                  )}

                  {plugin.error && (
                    <div className="plugin-error">{plugin.error}</div>
                  )}
                </div>

                <label className="switch">
                  <input
                    type="checkbox"
                    checked={plugin.enabled}
                    disabled={plugin.invalidManifest}
                    aria-label={t('plugins.toggleLabel', { name })}
                    onChange={(e) => void onTogglePlugin(plugin.id, e.target.checked)}
                  />
                  <span className="switch-track" />
                </label>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
