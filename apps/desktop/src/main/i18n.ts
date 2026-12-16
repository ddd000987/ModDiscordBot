import { FALLBACK_LANGUAGE, matchLanguage } from '../shared/i18n.ts';

type LocaleDict = Record<string, unknown>;

const localeModules = import.meta.glob<LocaleDict>('../shared/locales/*.json', {
  eager: true,
  import: 'default',
});

const locales: Record<string, LocaleDict> = {};
for (const [filePath, dict] of Object.entries(localeModules)) {
  const match = /\/([^/]+)\.json$/.exec(filePath.replaceAll('\\', '/'));
  if (match?.[1]) {
    locales[match[1]] = dict;
  }
}

export function getAvailableLanguages(): string[] {
  const keys = Object.keys(locales);
  keys.sort((a, b) => {
    if (a === FALLBACK_LANGUAGE) return -1;
    if (b === FALLBACK_LANGUAGE) return 1;
    return a.localeCompare(b);
  });
  return keys;
}

function lookup(dict: LocaleDict | undefined, key: string): string | null {
  if (!dict) return null;
  let current: unknown = dict;
  for (const part of key.split('.')) {
    if (typeof current !== 'object' || current === null || !(part in current)) {
      return null;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === 'string' ? current : null;
}

export function translate(
  language: string,
  key: string,
  vars?: Record<string, string | number>,
): string {
  const available = getAvailableLanguages();
  const resolved = matchLanguage(language, available) ?? FALLBACK_LANGUAGE;
  const template =
    lookup(locales[resolved], key) ?? lookup(locales[FALLBACK_LANGUAGE], key) ?? key;

  if (!vars) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (all, name: string) =>
    name in vars ? String(vars[name]) : all,
  );
}
