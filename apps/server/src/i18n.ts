import type { LocalizedText } from '@moddiscordbot/core';
import { LOCALES, type LocaleMessages } from './locales.ts';

export const FALLBACK_LANGUAGE = 'en';

/**
 * Normalize a POSIX locale string such as `zh_TW.UTF-8` or `en_US.UTF-8@euro`
 * into a BCP-47 tag (`zh-TW`, `en-US`). Returns null for `C`/`POSIX`/empty.
 */
export function normalizePosixLocale(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withoutEncoding = trimmed.split('.')[0]!.split('@')[0]!.trim();
  if (!withoutEncoding) return null;
  const upper = withoutEncoding.toUpperCase();
  if (upper === 'C' || upper === 'POSIX') return null;
  return withoutEncoding.replaceAll('_', '-');
}

/**
 * Resolve a single BCP-47 locale tag against the available language codes.
 * Traditional Chinese locales (`zh-TW`, `zh-HK`, `zh-MO`, `zh-Hant*`) map to `zh-TW`
 * when available; exact and base-language matches are checked before falling back.
 */
export function matchLanguage(
  locale: string | null | undefined,
  available: readonly string[],
): string | null {
  if (!locale) return null;
  const trimmed = locale.trim();
  if (!trimmed) return null;

  const exact = available.find((lang) => lang.toLowerCase() === trimmed.toLowerCase());
  if (exact) return exact;

  const lower = trimmed.toLowerCase().replaceAll('_', '-');
  if (/^zh-(tw|hk|mo|hant)(-|$)/.test(lower)) {
    const zhTw = available.find((lang) => lang.toLowerCase() === 'zh-tw');
    if (zhTw) return zhTw;
  }

  const base = lower.split('-')[0];
  if (base && base !== 'zh') {
    const baseMatch = available.find((lang) => lang.toLowerCase() === base);
    if (baseMatch) return baseMatch;
  }

  return null;
}

/**
 * Detect the best language from an ordered list of preferred system locales.
 * Falls back to `en`.
 */
export function detectLanguage(
  preferredLocales: readonly (string | null | undefined)[],
  available: readonly string[],
): string {
  for (const locale of preferredLocales) {
    const matched = matchLanguage(locale, available);
    if (matched) return matched;
  }
  return available.includes(FALLBACK_LANGUAGE)
    ? FALLBACK_LANGUAGE
    : (available[0] ?? FALLBACK_LANGUAGE);
}

export function getAvailableLanguages(
  locales: Record<string, LocaleMessages> = LOCALES,
): string[] {
  const keys = Object.keys(locales);
  keys.sort((a, b) => {
    if (a === FALLBACK_LANGUAGE) return -1;
    if (b === FALLBACK_LANGUAGE) return 1;
    return a.localeCompare(b);
  });
  return keys;
}

/**
 * Resolve console language from environment variables and system locale:
 * 1. `MODDISCORDBOT_LANGUAGE` env if set and not `'system'`
 * 2. `LC_ALL`, `LC_MESSAGES`, `LANG` (POSIX normalized)
 * 3. `Intl.DateTimeFormat().resolvedOptions().locale`
 * 4. fallback `'en'`
 */
export function resolveConsoleLanguage(
  env: NodeJS.ProcessEnv = process.env,
  available: readonly string[] = getAvailableLanguages(),
  intlLocale: string = Intl.DateTimeFormat().resolvedOptions().locale,
): { language: string; setting: string } {
  const rawSetting = env.MODDISCORDBOT_LANGUAGE?.trim();
  if (rawSetting && rawSetting.toLowerCase() !== 'system') {
    const matched = matchLanguage(normalizePosixLocale(rawSetting) ?? rawSetting, available);
    if (matched) {
      return { language: matched, setting: matched };
    }
  }

  const candidates = [
    normalizePosixLocale(env.LC_ALL),
    normalizePosixLocale(env.LC_MESSAGES),
    normalizePosixLocale(env.LANG),
    intlLocale,
  ];
  return {
    language: detectLanguage(candidates, available),
    setting: 'system',
  };
}

/**
 * Pick localized text from a plugin manifest's `LocalizedText` map.
 */
export function pickLocalizedText(text: LocalizedText, language: string): string {
  const keys = Object.keys(text);
  const matched = matchLanguage(language, keys);
  if (matched && text[matched]) {
    return text[matched];
  }
  return text.en;
}

/**
 * Translate a console message key with `{name}` placeholder interpolation.
 */
export function translate(
  language: string,
  key: string,
  vars?: Record<string, string | number>,
  locales: Record<string, LocaleMessages> = LOCALES,
): string {
  const available = getAvailableLanguages(locales);
  const resolved = matchLanguage(language, available) ?? FALLBACK_LANGUAGE;
  const template =
    locales[resolved]?.[key] ?? locales[FALLBACK_LANGUAGE]?.[key] ?? key;

  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (all, name: string) =>
    name in vars ? String(vars[name]) : all,
  );
}
