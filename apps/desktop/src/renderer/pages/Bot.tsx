import { Icon } from '../Icon.tsx';
import { SettingSwitch } from '../SettingSwitch.tsx';
import { Mascot } from '../Mascot.tsx';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { DesktopBotState, TokenStatus } from '../../shared/types.ts';

const DEVELOPER_PORTAL_URL = 'https://discord.com/developers/applications';

interface BotPageProps {
  autoConnect: boolean;
  onAutoConnect: (checked: boolean) => Promise<void>;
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
  autoConnect,
  onAutoConnect,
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

      <section className="connection">
        <div className="scene"><Mascot /></div>
        <div className="connection-info" role="status">
          <div className="status-label">
            {isOnline && state.user?.avatarUrl
              ? <img className="bot-avatar" src={state.user.avatarUrl} alt="" />
              : <span className={`status-dot ${state.status}`} />}
            {t(`status.${state.status}`)}
          </div>
          {state.status === 'stopped' && (
            <div>{t(token.hasToken ? 'bot.statusCard.ready' : 'bot.statusCard.noToken')}</div>
          )}
          {isOnline && state.user && (
            <div>{t('bot.statusCard.loggedInAs', { tag: state.user.tag })}</div>
          )}
        </div>
        <div className="actions-row">
          <button
            type="button"
            className="btn"
            disabled={!isBusy && !token.hasToken}
            onClick={() => void (isBusy ? onDisconnect() : onConnect())}
          >
            <Icon name="connect" size={16} />
            {t(isBusy ? 'bot.token.disconnect' : 'bot.token.connect')}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!isOnline}
            onClick={() => void onOpenInvite()}
            title={!isOnline ? t('bot.invite.hintOffline') : undefined}
          >
            <Icon name="invite" size={16} />
            {t('bot.invite.button')}
          </button>
        </div>
      </section>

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

      <section className="card credentials">
        <div className="token-heading">
          <h2 className="card-title">
            <Icon name="key" size={19} />
            <label htmlFor="bot-token-input">{t('bot.token.title')}</label>
          </h2>
          {token.hasToken && token.hint && (
            <span className="muted">{t('bot.token.savedHint', { hint: `••••${token.hint}` })}</span>
          )}
        </div>
        <form className="input-row" onSubmit={(e) => void handleSubmit(e)}>
          <div className="token-field">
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
              aria-label={t(showToken ? 'bot.token.hide' : 'bot.token.show')}
              title={t(showToken ? 'bot.token.hide' : 'bot.token.show')}
              onClick={() => setShowToken((prev) => !prev)}
            >
              <Icon name={showToken ? 'hide' : 'show'} />
            </button>
          </div>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving || !tokenInput.trim()}
          >
            {t('bot.token.saveAndConnect')}
          </button>
        </form>
        <div className="muted">
          {t('bot.token.helpText')}{' '}
          <button
            type="button"
            className="btn-link"
            onClick={() => void onOpenExternal(DEVELOPER_PORTAL_URL)}
          >
            {t('bot.token.helpLink')} <Icon name="external" size={14} />
          </button>
        </div>
        <SettingSwitch name="autoConnect" checked={autoConnect} onChange={onAutoConnect} />
      </section>
    </div>
  );
}
