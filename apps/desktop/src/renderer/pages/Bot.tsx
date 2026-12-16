import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { DesktopBotState, TokenStatus } from '../../shared/types.ts';

const DEVELOPER_PORTAL_URL = 'https://discord.com/developers/applications';

interface BotPageProps {
  state: DesktopBotState;
  token: TokenStatus;
  needsReinvite: boolean;
  onSaveTokenAndConnect: (token: string) => Promise<void>;
  onConnect: () => Promise<void>;
  onDisconnect: () => Promise<void>;
  onRetry: () => Promise<void>;
  onOpenInvite: () => Promise<void>;
  onOpenExternal: (url: string) => Promise<void>;
}

export function BotPage({
  state,
  token,
  needsReinvite,
  onSaveTokenAndConnect,
  onConnect,
  onDisconnect,
  onRetry,
  onOpenInvite,
  onOpenExternal,
}: BotPageProps) {
  const { t } = useTranslation();
  const [tokenInput, setTokenInput] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [saving, setSaving] = useState(false);

  const isOnline = state.status === 'online';
  const isConnecting = state.status === 'connecting';
  const isBusy = isOnline || isConnecting;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = tokenInput.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      await onSaveTokenAndConnect(trimmed);
      setTokenInput('');
      setShowToken(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <h1>{t('bot.title')}</h1>
        <p>{t('bot.subtitle')}</p>
      </div>

      <section className="card">
        <div className="status-row">
          <div className="status-left">
            <span className={`status-dot ${state.status}`} aria-hidden="true" />
            <div>
              <div className="status-label">{t(`status.${state.status}`)}</div>
              {!token.hasToken && state.status === 'stopped' && (
                <div className="muted">{t('bot.statusCard.noToken')}</div>
              )}
              {isOnline && state.user && (
                <div className="muted">
                  {t('bot.statusCard.loggedInAs', { tag: state.user.tag })}
                </div>
              )}
            </div>
          </div>

          {isOnline && state.user && (
            <div className="bot-identity">
              {state.user.avatarUrl && (
                <img
                  className="bot-avatar"
                  src={state.user.avatarUrl}
                  alt={state.user.tag}
                />
              )}
              <span>{state.user.tag}</span>
            </div>
          )}
        </div>

        <div className="actions-row">
          {isBusy ? (
            <button type="button" className="btn" onClick={() => void onDisconnect()}>
              {t('bot.token.disconnect')}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!token.hasToken}
              onClick={() => void onConnect()}
            >
              {t('bot.token.connect')}
            </button>
          )}

          <button
            type="button"
            className="btn"
            disabled={!isOnline}
            onClick={() => void onOpenInvite()}
            title={!isOnline ? t('bot.invite.hintOffline') : undefined}
          >
            {t('bot.invite.button')}
          </button>
        </div>

        {needsReinvite && (
          <div className="banner" role="status">
            <span>{t('bot.invite.reinviteHint')}</span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!isOnline}
              onClick={() => void onOpenInvite()}
              title={!isOnline ? t('bot.invite.hintOffline') : undefined}
            >
              {t('bot.invite.button')}
            </button>
          </div>
        )}
      </section>

      {state.status === 'error' && state.error && (
        <section className="error-box" role="alert">
          <div className="error-box-title">{t('bot.errors.title')}</div>
          <div>
            {state.error.code === 'UNKNOWN'
              ? t('bot.errors.UNKNOWN', { message: state.error.message })
              : t(`bot.errors.${state.error.code}`)}
          </div>

          {state.error.code === 'DISALLOWED_INTENTS' && (
            <>
              <p className="error-steps">{t('bot.errors.DISALLOWED_INTENTS_STEPS')}</p>
              <div className="actions-row">
                <button
                  type="button"
                  className="btn"
                  onClick={() => void onOpenExternal(DEVELOPER_PORTAL_URL)}
                >
                  {t('bot.errors.openPortal')}
                </button>
              </div>
            </>
          )}

          {state.error.code === 'BOT_CRASHED' && (
            <div className="actions-row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void onRetry()}
              >
                {t('bot.errors.retry')}
              </button>
            </div>
          )}
        </section>
      )}

      <section className="card">
        <h2 className="card-title">{t('bot.token.title')}</h2>

        {token.hasToken && token.hint && (
          <div className="muted">
            {t('bot.token.savedHint', { hint: `••••${token.hint}` })}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)}>
          <label className="field-label" htmlFor="bot-token-input">
            {t('bot.token.label')}
          </label>
          <div className="input-row">
            <input
              id="bot-token-input"
              className="text-input"
              type={showToken ? 'text' : 'password'}
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder={t('bot.token.placeholder')}
              autoComplete="off"
              spellCheck={false}
            />
            <button
              type="button"
              className="btn"
              onClick={() => setShowToken((prev) => !prev)}
            >
              {showToken ? t('bot.token.hide') : t('bot.token.show')}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || tokenInput.trim().length === 0}
            >
              {t('bot.token.saveAndConnect')}
            </button>
          </div>
        </form>

        <div className="muted">
          {t('bot.token.helpText')}{' '}
          <button
            type="button"
            className="btn-link"
            onClick={() => void onOpenExternal(DEVELOPER_PORTAL_URL)}
          >
            {t('bot.token.helpLink')}
          </button>
        </div>
      </section>
    </div>
  );
}
