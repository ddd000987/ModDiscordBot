import fs from 'node:fs';
import path from 'node:path';
import type { AppSettings } from '../shared/types.ts';
import { DEFAULT_STORE_URL, LEGACY_STORE_URLS } from '@moddiscordbot/store/url';

export const SETTINGS_FILE = 'app-settings.json';
export { DEFAULT_STORE_URL };

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'system',
  launchAtLogin: false,
  autoConnect: true,
  checkUpdates: true,
  storeUrl: DEFAULT_STORE_URL,
  storeTrustNoticeDismissed: false,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeStoreUrl(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (trimmed.length === 0 || LEGACY_STORE_URLS.includes(trimmed)) return DEFAULT_STORE_URL;
  return trimmed;
}

export function loadSettings(dataDir: string): AppSettings {
  const filePath = path.join(dataDir, SETTINGS_FILE);
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      return { ...DEFAULT_SETTINGS };
    }
    return {
      language:
        typeof parsed.language === 'string' && parsed.language.trim().length > 0
          ? parsed.language.trim()
          : DEFAULT_SETTINGS.language,
      launchAtLogin:
        typeof parsed.launchAtLogin === 'boolean'
          ? parsed.launchAtLogin
          : DEFAULT_SETTINGS.launchAtLogin,
      autoConnect:
        typeof parsed.autoConnect === 'boolean'
          ? parsed.autoConnect
          : DEFAULT_SETTINGS.autoConnect,
      checkUpdates:
        typeof parsed.checkUpdates === 'boolean'
          ? parsed.checkUpdates
          : DEFAULT_SETTINGS.checkUpdates,
      storeUrl: normalizeStoreUrl(parsed.storeUrl, DEFAULT_SETTINGS.storeUrl),
      storeTrustNoticeDismissed:
        typeof parsed.storeTrustNoticeDismissed === 'boolean'
          ? parsed.storeTrustNoticeDismissed
          : DEFAULT_SETTINGS.storeTrustNoticeDismissed,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(dataDir: string, settings: AppSettings): void {
  fs.mkdirSync(dataDir, { recursive: true });
  const filePath = path.join(dataDir, SETTINGS_FILE);
  fs.writeFileSync(filePath, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
}

export function updateSettings(dataDir: string, patch: Partial<AppSettings>): AppSettings {
  const current = loadSettings(dataDir);
  const next: AppSettings = {
    language:
      typeof patch.language === 'string' && patch.language.trim().length > 0
        ? patch.language.trim()
        : current.language,
    launchAtLogin:
      typeof patch.launchAtLogin === 'boolean' ? patch.launchAtLogin : current.launchAtLogin,
    autoConnect:
      typeof patch.autoConnect === 'boolean' ? patch.autoConnect : current.autoConnect,
    checkUpdates:
      typeof patch.checkUpdates === 'boolean' ? patch.checkUpdates : current.checkUpdates,
    storeUrl:
      patch.storeUrl !== undefined
        ? normalizeStoreUrl(patch.storeUrl, current.storeUrl)
        : current.storeUrl,
    storeTrustNoticeDismissed:
      typeof patch.storeTrustNoticeDismissed === 'boolean'
        ? patch.storeTrustNoticeDismissed
        : current.storeTrustNoticeDismissed,
  };
  saveSettings(dataDir, next);
  return next;
}
