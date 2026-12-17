import { Icon } from '../Icon.tsx';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConfigField } from '@moddiscordbot/sdk';
import { pickLocalizedText } from '../../shared/i18n.ts';
import type { InstalledPlugin, PluginConfigResult } from '../../shared/types.ts';

interface PluginsPageProps {
  onBrowse: () => void;
  plugins: InstalledPlugin[];
  language: string;
  needsRestart: boolean;
  onTogglePlugin: (pluginId: string, enabled: boolean) => Promise<void>;
  onSavePluginConfig: (
    pluginId: string,
    values: Record<string, unknown>,
  ) => Promise<PluginConfigResult>;
  onRestart: () => Promise<void>;
}

type FormValue = string | boolean;

function getDefaultFormValue(field: ConfigField): FormValue {
  if (field.type === 'boolean') {
    return typeof field.default === 'boolean' ? field.default : false;
  }
  if (field.type === 'number') {
    return typeof field.default === 'number' && Number.isFinite(field.default)
      ? String(field.default)
      : '';
  }
  return typeof field.default === 'string' ? field.default : '';
}

function getInitialFormValues(
  schema: ConfigField[],
  stored: Record<string, unknown>,
): Record<string, FormValue> {
  const values: Record<string, FormValue> = {};
  for (const field of schema) {
    const raw = stored[field.key];
    if (field.type === 'boolean') {
      values[field.key] = typeof raw === 'boolean' ? raw : getDefaultFormValue(field);
    } else if (field.type === 'number') {
      values[field.key] =
        typeof raw === 'number' && Number.isFinite(raw)
          ? String(raw)
          : getDefaultFormValue(field);
    } else if (field.type === 'select') {
      const validOption =
        typeof raw === 'string' && (field.options ?? []).some((opt) => opt.value === raw);
      values[field.key] = validOption ? raw : getDefaultFormValue(field);
    } else {
      values[field.key] = typeof raw === 'string' ? raw : getDefaultFormValue(field);
    }
  }
  return values;
}

function buildConfigPayload(
  schema: ConfigField[],
  formValues: Record<string, FormValue>,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of schema) {
    const raw = formValues[field.key];
    if (field.type === 'boolean') {
      payload[field.key] = Boolean(raw);
    } else if (field.type === 'number') {
      const str = typeof raw === 'string' ? raw.trim() : '';
      if (str === '') {
        payload[field.key] = null;
      } else {
        payload[field.key] = Number(str);
      }
    } else if (field.type === 'select') {
      const str = typeof raw === 'string' ? raw : '';
      payload[field.key] = str === '' ? null : str;
    } else {
      const str = typeof raw === 'string' ? raw : '';
      payload[field.key] = str === '' && !field.required ? null : str;
    }
  }
  return payload;
}

export function PluginsPage({
  onBrowse,
  plugins,
  language,
  needsRestart,
  onTogglePlugin,
  onSavePluginConfig,
  onRestart,
}: PluginsPageProps) {
  const { t } = useTranslation();
  const [editingPlugin, setEditingPlugin] = useState<InstalledPlugin | null>(null);
  const [formValues, setFormValues] = useState<Record<string, FormValue>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editingPlugin) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        setEditingPlugin(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editingPlugin, saving]);

  function openSettings(plugin: InstalledPlugin) {
    const schema = plugin.configSchema ?? [];
    if (schema.length === 0 && !plugin.settingsNote) return;
    setEditingPlugin(plugin);
    setFormValues(getInitialFormValues(schema, plugin.config));
    setErrors({});
  }

  function closeSettings() {
    if (saving) return;
    setEditingPlugin(null);
  }

  function handleResetDefaults() {
    if (!editingPlugin?.configSchema) return;
    const defaults: Record<string, FormValue> = {};
    for (const field of editingPlugin.configSchema) {
      defaults[field.key] = getDefaultFormValue(field);
    }
    setFormValues(defaults);
    setErrors({});
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!editingPlugin?.configSchema || saving) return;

    setSaving(true);
    setErrors({});
    try {
      const payload = buildConfigPayload(editingPlugin.configSchema, formValues);
      const result = await onSavePluginConfig(editingPlugin.id, payload);
      if (result.ok) {
        setEditingPlugin(null);
      } else {
        setErrors(result.errors);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setErrors({ _: message });
    } finally {
      setSaving(false);
    }
  }

  function translateFieldError(field: ConfigField, code: string): string {
    switch (code) {
      case 'required':
      case 'type':
      case 'integer':
      case 'option':
      case 'unknown':
        return t(`plugins.settings.errors.${code}`);
      case 'min':
        return t('plugins.settings.errors.min', { min: field.min });
      case 'max':
        return t('plugins.settings.errors.max', { max: field.max });
      default:
        return t('plugins.settings.errors.generic', { message: code });
    }
  }

  function translateGeneralError(code: string): string {
    if (code === 'not_found') {
      return t('plugins.settings.errors.not_found');
    }
    return t('plugins.settings.errors.generic', { message: code });
  }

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
          <Icon name="plugins" size={36} />
          <p>{t('plugins.empty')}</p>
          <button type="button" className="btn btn-primary" onClick={onBrowse}>
            <Icon name="store" />{t('plugins.browse')}
          </button>
        </section>
      ) : (
        <div className="plugin-list">
          {plugins.map((plugin) => {
            const name = pickLocalizedText(plugin.name, language);
            const description = pickLocalizedText(plugin.description, language);
            const hasSettings =
              !plugin.invalidManifest &&
              ((Array.isArray(plugin.configSchema) && plugin.configSchema.length > 0) ||
                Boolean(plugin.settingsNote));

            return (
              <article key={plugin.id} className="plugin-card">
                <span className="tile"><Icon name="plugins" /></span>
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

                <div className="plugin-actions">
                  {hasSettings && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => openSettings(plugin)}
                    >
                      <Icon name="general" size={16} />{t('plugins.settings.button')}
                    </button>
                  )}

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
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editingPlugin && (() => {
        const schema = editingPlugin.configSchema ?? [];
        const hasFields = schema.length > 0;
        return (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closeSettings();
            }
          }}
        >
          <form className="modal-card modal-card-form" noValidate onSubmit={(e) => void handleSubmit(e)}>
            <h2 className="card-title">
              {t('plugins.settings.title', {
                name: pickLocalizedText(editingPlugin.name, language),
              })}
            </h2>

            {editingPlugin.settingsNote && (
              <p className="settings-note">
                {pickLocalizedText(editingPlugin.settingsNote, language)}
              </p>
            )}

            {errors._ && (
              <div className="plugin-error" role="alert">
                {translateGeneralError(errors._)}
              </div>
            )}

            {hasFields && (
            <div className="config-form">
              {schema.map((field) => {
                const label = pickLocalizedText(field.label, language);
                const description = field.description
                  ? pickLocalizedText(field.description, language)
                  : undefined;
                const placeholder = field.placeholder
                  ? pickLocalizedText(field.placeholder, language)
                  : undefined;
                const fieldId = `plugin-config-${editingPlugin.id}-${field.key}`;
                const fieldError = errors[field.key];
                const currentValue = formValues[field.key];

                if (field.type === 'boolean') {
                  return (
                    <div key={field.key} className="config-field">
                      <div className="setting-row">
                        <div className="setting-info">
                          <label className="setting-label" htmlFor={fieldId}>
                            {label}
                          </label>
                          {description && <div className="muted">{description}</div>}
                        </div>
                        <label className="switch">
                          <input
                            id={fieldId}
                            type="checkbox"
                            checked={Boolean(currentValue)}
                            onChange={(e) =>
                              setFormValues((prev) => ({
                                ...prev,
                                [field.key]: e.target.checked,
                              }))
                            }
                          />
                          <span className="switch-track" />
                        </label>
                      </div>
                      {fieldError && (
                        <div className="plugin-error">
                          {translateFieldError(field, fieldError)}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div key={field.key} className="config-field">
                    <label className="field-label" htmlFor={fieldId}>
                      {label}
                    </label>
                    {description && <div className="muted">{description}</div>}

                    {field.type === 'string' && (
                      <input
                        id={fieldId}
                        type="text"
                        className="text-input"
                        value={typeof currentValue === 'string' ? currentValue : ''}
                        placeholder={placeholder}
                        onChange={(e) =>
                          setFormValues((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                      />
                    )}

                    {field.type === 'text' && (
                      <textarea
                        id={fieldId}
                        className="text-input config-textarea"
                        rows={3}
                        value={typeof currentValue === 'string' ? currentValue : ''}
                        placeholder={placeholder}
                        onChange={(e) =>
                          setFormValues((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                      />
                    )}

                    {field.type === 'number' && (
                      <input
                        id={fieldId}
                        type="number"
                        className="text-input"
                        value={typeof currentValue === 'string' ? currentValue : ''}
                        placeholder={placeholder}
                        min={field.min}
                        max={field.max}
                        step={field.integer ? 1 : 'any'}
                        onChange={(e) =>
                          setFormValues((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                      />
                    )}

                    {field.type === 'select' && (
                      <select
                        id={fieldId}
                        className="select-input config-select"
                        value={typeof currentValue === 'string' ? currentValue : ''}
                        onChange={(e) =>
                          setFormValues((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                      >
                        {(!field.required || currentValue === '') && (
                          <option value="">{t('plugins.settings.unsetOption')}</option>
                        )}
                        {(field.options ?? []).map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {pickLocalizedText(opt.label, language)}
                          </option>
                        ))}
                      </select>
                    )}

                    {fieldError && (
                      <div className="plugin-error">
                        {translateFieldError(field, fieldError)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            )}

            {!hasFields ? (
              <div className="modal-actions">
                <button type="button" className="btn btn-primary" onClick={closeSettings}>
                  {t('plugins.settings.close')}
                </button>
              </div>
            ) : (
            <div className="modal-actions modal-actions-split">
              <button
                type="button"
                className="btn"
                disabled={saving}
                onClick={handleResetDefaults}
              >
                {t('plugins.settings.reset')}
              </button>
              <div className="modal-actions-group">
                <button
                  type="button"
                  className="btn"
                  disabled={saving}
                  onClick={closeSettings}
                >
                  {t('plugins.settings.cancel')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {t('plugins.settings.save')}
                </button>
              </div>
            </div>
            )}
          </form>
        </div>
        );
      })()}
    </div>
  );
}
