import type { LocalizedText } from '@moddiscordbot/sdk';

export const FALLBACK_LANGUAGE = 'en';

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

/**
 * Resolve a user's language setting (`'system'` or an explicit language code)
 * against available locales and preferred system locales.
 */
export function resolveAppLanguage(
  setting: string,
  preferredLocales: readonly (string | null | undefined)[],
  available: readonly string[],
): string {
  if (setting !== 'system') {
    const explicit = matchLanguage(setting, available);
    if (explicit) return explicit;
  }
  return detectLanguage(preferredLocales, available);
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
